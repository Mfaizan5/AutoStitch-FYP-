const CustomizationRequest = require('../models/CustomizationRequest');
const Bid = require('../models/Bid');
const Order = require('../models/Order');
const Boutique = require('../models/Boutique');
const { z } = require('zod');
const sendEmail = require('../utils/sendEmail');
const { getOrderConfirmationTemplate } = require('../utils/emailTemplates');
const { resolveSafeFilePath, isSafeRemoteUrl } = require('../utils/securityUtils');

const customizationRequestSchema = z.object({
  productId: z.string().min(1, 'Product ID is required'),
  selectedRegions: z.array(z.enum(['neckline', 'sleeves', 'hemline', 'embroidery', 'collar', 'cuffs'])).min(1),
  description: z.string().max(2000).optional().default(''),
  referenceImages: z.array(z.string()).max(5).optional().default([]),
  budget: z.number().positive().optional(),
  previewImage: z.string().optional(),
});

const submitBidSchema = z.object({
  price: z.number().positive('Price must be positive'),
  timeline: z.number().int().positive('Timeline must be a positive number of days'),
  notes: z.string().max(1000).optional(),
  portfolioImages: z.array(z.string()).max(5).optional().default([]),
});

// @desc    Create a customization request
// @route   POST /api/bids/request
// @access  Private (Customer)
const createCustomizationRequest = async (req, res) => {
  try {
    const parsed = customizationRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const errors = parsed.error.issues.map(i => i.message).join(', ');
      return res.status(400).json({ success: false, message: errors });
    }
    const { productId, selectedRegions, description, referenceImages, budget, previewImage } = parsed.data;

    const customizationRequest = await CustomizationRequest.create({
      customer: req.user._id,
      product: productId,
      selectedRegions,
      description,
      referenceImages,
      budget,
      previewImage: previewImage || '',
      status: 'submitted',
      expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000), // 72 hours
    });

    res.status(201).json({ success: true, data: customizationRequest });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get all customization requests (for boutiques to bid on)
// @route   GET /api/bids/requests
// @access  Private (Boutique Owner)
const getAvailableRequests = async (req, res) => {
  try {
    const boutique = await Boutique.findOne({ owner: req.user._id });
    if (!boutique) {
      return res.status(404).json({ success: false, message: 'Boutique not found' });
    }

    // Find requests that are open (submitted or bidding) 
    // AND not created by this boutique owner
    // AND that this boutique hasn't bid on yet
    const requests = await CustomizationRequest.find({
      status: { $in: ['submitted', 'bidding'] },
      customer: { $ne: req.user._id },
      bids: { $nin: await Bid.find({ boutique: boutique._id }).distinct('customizationRequest') }
    })
      .populate('customer', 'name avatar')
      .populate('product', 'name images category')
      .lean();

    // Handle mock products that couldn't be populated
    const data = requests.map(req => {
      if (!req.product || typeof req.product === 'string') {
        return {
          ...req,
          product: { name: 'Editorial Garment', images: [req.referenceImages[0] || ''], category: 'Luxury Pret' }
        };
      }
      return req;
    });

    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Submit a bid for a customization request
// @route   POST /api/bids/requests/:requestId/bid
// @access  Private (Boutique Owner)
const submitBid = async (req, res) => {
  try {
    const parsed = submitBidSchema.safeParse(req.body);
    if (!parsed.success) {
      const errors = parsed.error.issues.map(i => i.message).join(', ');
      return res.status(400).json({ success: false, message: errors });
    }
    const { price, timeline, notes, portfolioImages } = parsed.data;
    const { requestId } = req.params;

    const boutique = await Boutique.findOne({ owner: req.user._id });
    if (!boutique) {
      return res.status(404).json({ success: false, message: 'Boutique not found' });
    }

    const request = await CustomizationRequest.findById(requestId);
    if (!request) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    if (request.status !== 'submitted' && request.status !== 'bidding') {
      return res.status(400).json({ success: false, message: 'Request is no longer open for bidding' });
    }

    // Check if boutique already bid
    const existingBid = await Bid.findOne({ customizationRequest: requestId, boutique: boutique._id });
    if (existingBid) {
      return res.status(400).json({ success: false, message: 'You have already submitted a bid for this request' });
    }

    const bid = await Bid.create({
      customizationRequest: requestId,
      boutique: boutique._id,
      price,
      timeline,
      notes,
      portfolioImages,
    });

    // Update request status to 'bidding' and add bid reference
    request.status = 'bidding';
    if (!request.bids.includes(bid._id)) {
      request.bids.push(bid._id);
    }
    await request.save();

    res.status(201).json({ success: true, data: bid });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get bids for a specific customization request (for customer)
// @route   GET /api/bids/requests/:requestId/bids
// @access  Private (Customer)
const getBidsForRequest = async (req, res) => {
  try {
    const { requestId } = req.params;
    const request = await CustomizationRequest.findById(requestId)
      .populate({
        path: 'bids',
        populate: { path: 'boutique', select: 'name logo reputationScore owner' }
      });

    if (!request) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    // Only customer who made the request can see the bids
    if (request.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to view these bids' });
    }

    // If a bid is already accepted, only return that one (remove others from view)
    if (request.status === 'bid_accepted' && request.acceptedBid) {
      const acceptedBid = await Bid.findById(request.acceptedBid)
        .populate({ path: 'boutique', select: 'name logo reputationScore owner' })
        .lean();
      return res.status(200).json({ success: true, data: acceptedBid ? [acceptedBid] : [] });
    }

    res.status(200).json({ success: true, data: request.bids });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Accept a bid
// @route   PATCH /api/bids/requests/:requestId/accept/:bidId
// @access  Private (Customer)
const acceptBid = async (req, res) => {
  try {
    const { requestId, bidId } = req.params;
    const { paymentMethod = 'cod' } = req.body;
    console.log(`[AcceptBid] Start - Request: ${requestId}, Bid: ${bidId}, User: ${req.user._id}, Method: ${paymentMethod}`);

    const request = await CustomizationRequest.findById(requestId);
    if (!request) return res.status(404).json({ success: false, message: 'Request not found' });

    if (request.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    if (request.status === 'bid_accepted' || request.status === 'completed' || request.status === 'cancelled') {
      return res.status(400).json({ success: false, message: `This customization request is already ${request.status}` });
    }

    const bid = await Bid.findById(bidId);
    if (!bid) return res.status(404).json({ success: false, message: 'Bid not found' });

    if (bid.customizationRequest.toString() !== requestId.toString()) {
      return res.status(400).json({ success: false, message: 'Bid does not belong to this customization request' });
    }

    if (bid.status !== 'pending') {
      return res.status(400).json({ success: false, message: `This bid is already ${bid.status}` });
    }

    // Fetch the original product being customized to get its image
    const Product = require('../models/Product');
    const mongoose = require('mongoose');
    let productImage = '';
    let productId = null;
    if (request.product && mongoose.Types.ObjectId.isValid(request.product)) {
      productId = request.product._id || request.product;
      const productDoc = await Product.findById(productId);
      if (productDoc && productDoc.images && productDoc.images.length > 0) {
        productImage = productDoc.images[0];
      }
    }

    // Create a New Order automatically
    const acceptedBoutique = await Boutique.findById(bid.boutique);

    // Create the Order document
    try {
      console.log(`[AcceptBid] Attempting Order.create for Request: ${requestId}`);
      const referencePhoto = request.referenceImages?.[0] || productImage || '';
      const order = await Order.create({
        customer: req.user._id,
        boutique: bid.boutique,
        items: [{
          ...(productId ? { product: productId } : {}),
          name: `Custom Tailored Garment: ${request.description ? request.description.substring(0, 35) : 'Bespoke Piece'}`,
          image: referencePhoto,
          price: bid.price,
          quantity: 1,
          boutique: bid.boutique
        }],
        shippingAddress: {
          street: req.user.address?.street || 'Studio Delivery / Address on File',
          city: req.user.address?.city || 'Lahore',
          province: req.user.address?.province || 'Punjab',
          postalCode: req.user.address?.postalCode || '54000'
        },
        paymentMethod,
        itemsTotal: bid.price,
        total: bid.price,
        status: 'placed',
        isCustomOrder: true,
        customizationRequest: requestId,
        notes: `Custom Stitching Request: ${request.description || ''} | Regions: ${(request.selectedRegions || []).join(', ')}`
      });

      let stripeSessionUrl = null;

      // Mark this bid as accepted
      bid.status = 'accepted';
      await bid.save();

      // Reject all other bids for this request
      await Bid.updateMany(
        { customizationRequest: requestId, _id: { $ne: bidId } },
        { status: 'rejected' }
      );

      // Update Request status
      request.status = 'bid_accepted';
      request.acceptedBid = bidId;
      await request.save();

      console.log(`[AcceptBid] Order created successfully: ${order._id}`);

      // Notify the Boutique Owner
      const Notification = require('../models/Notification');
      if (acceptedBoutique) {
        await Notification.create({
          recipient: acceptedBoutique.owner,
          recipientModel: 'BoutiqueOwner',
          sender: req.user._id,
          senderModel: 'Customer',
          type: 'bid_accepted',
          title: 'New Order Confirmed!',
          message: `${req.user.name} has accepted your proposal and placed an order!`,
          link: '/boutique/orders'
        });
      }

      res.status(200).json({
        success: true,
        message: 'Bid accepted and Order created!',
        data: { request, bid, order, stripeSessionUrl }
      });

      // Send Confirmation Email Asynchronously
      try {
        await sendEmail({
          email: req.user.email,
          subject: `Boutique Order Confirmed - #AS-${order._id.toString().slice(-6).toUpperCase()}`,
          html: getOrderConfirmationTemplate(order, req.user.name)
        });
      } catch (emailErr) {
        console.error('CRITICAL: BID EMAIL DELIVERY FAILED:', emailErr.message);
      }
    } catch (createErr) {
      console.error('[AcceptBid] Order Creation Failed:', createErr);
      throw createErr; // Rethrow to be caught by outer catch
    }
  } catch (error) {
    console.error('[AcceptBid] General Error:', error);
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get customer's own customization requests
// @route   GET /api/bids/my-requests
// @access  Private (Customer)
const getMyRequests = async (req, res) => {
  try {
    const requests = await CustomizationRequest.find({ customer: req.user._id })
      .populate('product', 'name images')
      .sort({ createdAt: -1 })
      .lean();

    const data = requests.map(req => {
      if (!req.product || typeof req.product === 'string') {
        return {
          ...req,
          product: { name: 'Editorial Garment', images: [req.referenceImages[0] || ''] }
        };
      }
      return req;
    });

    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Delete a customization request
// @route   DELETE /api/bids/requests/:requestId
// @access  Private (Customer)
const deleteCustomizationRequest = async (req, res) => {
  try {
    const { requestId } = req.params;
    const request = await CustomizationRequest.findById(requestId);

    if (!request) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    // Only owner can delete
    if (request.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    // Optional: Only allow deletion if no bid is accepted
    if (request.status === 'bid_accepted') {
      return res.status(400).json({ success: false, message: 'Cannot delete a request after a bid has been accepted' });
    }

    // Delete associated bids first
    await Bid.deleteMany({ customizationRequest: requestId });

    // Delete the request
    await CustomizationRequest.findByIdAndDelete(requestId);

    res.status(200).json({ success: true, message: 'Request deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get boutique owner's bids
// @route   GET /api/bids/my-bids
// @access  Private (Boutique Owner)
const getMyBids = async (req, res) => {
  try {
    const boutique = await Boutique.findOne({ owner: req.user._id });
    if (!boutique) {
      return res.status(404).json({ success: false, message: 'Boutique not found' });
    }

    // Optional ?limit= (dashboard ke liye). Bina limit ke purana behavior.
    const limit = parseInt(req.query.limit, 10);
    let query = Bid.find({ boutique: boutique._id, status: 'pending' })
      .sort('-createdAt')
      .populate({
        path: 'customizationRequest',
        populate: { path: 'customer', select: 'name' }
      });
    if (limit > 0) query = query.limit(Math.min(limit, 100));
    const bids = await query.lean();

    res.json({ success: true, bids });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Generate AI preview for customization request (Side-by-Side review)
// @route   POST /api/bids/preview
// @access  Private (Customer)
const generateCustomizationPreview = async (req, res) => {
  try {
    const { productId, selectedRegions = [], referenceImages = [], description = '' } = req.body;
    const sharp = require('sharp');
    const path = require('path');
    const fs = require('fs');

    let baseBuffer = null;
    const Product = require('../models/Product');
    const mongoose = require('mongoose');

    if (productId && mongoose.Types.ObjectId.isValid(productId)) {
      const prod = await Product.findById(productId);
      if (prod && prod.images && prod.images.length > 0) {
        const rawImg = prod.images[0];
        try {
          if ((rawImg.startsWith('http://') || rawImg.startsWith('https://')) && isSafeRemoteUrl(rawImg)) {
            const resp = await fetch(rawImg);
            if (resp.ok) baseBuffer = Buffer.from(await resp.arrayBuffer());
          } else if (rawImg.startsWith('/Photos/') || rawImg.startsWith('Photos/')) {
            const clean = path.basename(rawImg.replace(/^\/?Photos\//, ''));
            const candidate = path.join(__dirname, '../../frontend/public/Photos', clean);
            if (fs.existsSync(candidate)) baseBuffer = fs.readFileSync(candidate);
          }
        } catch (_) { }
      }
    }

    if (!baseBuffer && referenceImages && referenceImages.length > 0) {
      try {
        const ref = referenceImages[0];
        if ((ref.startsWith('http://') || ref.startsWith('https://')) && isSafeRemoteUrl(ref)) {
          const resp = await fetch(ref);
          if (resp.ok) baseBuffer = Buffer.from(await resp.arrayBuffer());
        } else if (ref.startsWith('/uploads/')) {
          const safePath = resolveSafeFilePath(path.join(__dirname, '../uploads'), ref.replace(/^\/?uploads\//, ''));
          if (safePath && fs.existsSync(safePath)) baseBuffer = fs.readFileSync(safePath);
        }
      } catch (_) { }
    }

    if (!baseBuffer) {
      baseBuffer = await sharp({
        create: { width: 768, height: 1024, channels: 3, background: { r: 245, g: 240, b: 235 } }
      }).jpeg().toBuffer();
    }

    const metadata = await sharp(baseBuffer).metadata();
    const width = metadata.width || 768;
    const height = metadata.height || 1024;

    const compositeLayers = [];

    if (selectedRegions.includes('neckline') || selectedRegions.includes('collar')) {
      const neckSvg = `
        <svg width="${width}" height="${height}">
          <defs>
            <linearGradient id="goldShine" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#C5A059" stop-opacity="0.95" />
              <stop offset="50%" stop-color="#FFE8A3" stop-opacity="0.9" />
              <stop offset="100%" stop-color="#997736" stop-opacity="0.95" />
            </linearGradient>
          </defs>
          <path d="M ${width * 0.36} ${height * 0.20} Q ${width * 0.50} ${height * 0.36} ${width * 0.64} ${height * 0.20}" 
                stroke="url(#goldShine)" stroke-width="${Math.round(width * 0.025)}" fill="none" stroke-linecap="round" />
          <path d="M ${width * 0.40} ${height * 0.22} Q ${width * 0.50} ${height * 0.32} ${width * 0.60} ${height * 0.22}" 
                stroke="#FFFFFF" stroke-width="${Math.round(width * 0.008)}" stroke-dasharray="4,6" fill="none" opacity="0.8" />
        </svg>
      `;
      compositeLayers.push({ input: Buffer.from(neckSvg), top: 0, left: 0 });
    }

    if (selectedRegions.includes('sleeves') || selectedRegions.includes('cuffs')) {
      const sleeveSvg = `
        <svg width="${width}" height="${height}">
          <rect x="${width * 0.05}" y="${height * 0.42}" width="${width * 0.18}" height="${height * 0.04}" rx="4" fill="#C5A059" fill-opacity="0.88" />
          <rect x="${width * 0.77}" y="${height * 0.42}" width="${width * 0.18}" height="${height * 0.04}" rx="4" fill="#C5A059" fill-opacity="0.88" />
        </svg>
      `;
      compositeLayers.push({ input: Buffer.from(sleeveSvg), top: 0, left: 0 });
    }

    if (selectedRegions.includes('hemline')) {
      const hemSvg = `
        <svg width="${width}" height="${height}">
          <rect x="${width * 0.16}" y="${height * 0.76}" width="${width * 0.68}" height="${height * 0.035}" rx="3" fill="#C5A059" fill-opacity="0.88" />
          <line x1="${width * 0.16}" y1="${height * 0.80}" x2="${width * 0.84}" y2="${height * 0.80}" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="4,4" opacity="0.8" />
        </svg>
      `;
      compositeLayers.push({ input: Buffer.from(hemSvg), top: 0, left: 0 });
    }

    if (selectedRegions.includes('embroidery')) {
      const embSvg = `
        <svg width="${width}" height="${height}">
          <circle cx="${width * 0.5}" cy="${height * 0.44}" r="${width * 0.07}" fill="none" stroke="#C5A059" stroke-width="3" stroke-dasharray="6,4" opacity="0.85" />
          <circle cx="${width * 0.5}" cy="${height * 0.44}" r="${width * 0.03}" fill="#C5A059" opacity="0.6" />
        </svg>
      `;
      compositeLayers.push({ input: Buffer.from(embSvg), top: 0, left: 0 });
    }

    const badgeSvg = `
      <svg width="${width}" height="${height}">
        <rect x="${width - 200}" y="${height - 45}" width="190" height="35" rx="6" fill="#1A1A2E" fill-opacity="0.85" />
        <text x="${width - 105}" y="${height - 23}" font-family="sans-serif" font-size="11" font-weight="bold" fill="#C5A059" text-anchor="middle">
          ✨ BESPOKE AI PREVIEW
        </text>
      </svg>
    `;
    compositeLayers.push({ input: Buffer.from(badgeSvg), top: 0, left: 0 });

    let modifiedBuffer = baseBuffer;
    if (compositeLayers.length > 0) {
      modifiedBuffer = await sharp(baseBuffer)
        .composite(compositeLayers)
        .webp({ quality: 90 })
        .toBuffer();
    }

    const previewFilename = `preview_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.webp`;
    const previewDir = path.join(__dirname, '../uploads/custom_previews');
    if (!fs.existsSync(previewDir)) {
      fs.mkdirSync(previewDir, { recursive: true });
    }

    const previewFilePath = path.join(previewDir, previewFilename);
    fs.writeFileSync(previewFilePath, modifiedBuffer);

    const previewUrl = `/uploads/custom_previews/${previewFilename}`;

    res.json({
      success: true,
      previewUrl,
      regionsApplied: selectedRegions,
      summary: `AI Customization preview generated for: ${selectedRegions.join(', ')}.`
    });
  } catch (error) {
    console.error('Customization Preview Error:', error);
    res.status(500).json({ success: false, message: 'Failed to generate customization preview', error: error.message });
  }
};

module.exports = {
  createCustomizationRequest,
  generateCustomizationPreview,
  getAvailableRequests,
  submitBid,
  getBidsForRequest,
  acceptBid,
  getMyRequests,
  deleteCustomizationRequest,
  getMyBids,
};
