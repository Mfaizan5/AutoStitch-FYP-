import { useState, useEffect, lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import axios from 'axios';
import API_URL from './config/api';

// Layout
import Navbar from './components/Navbar/Navbar';
import Footer from './components/Footer/Footer';
import ScrollToTop from './components/ScrollToTop';
import CartDrawer from './components/CartDrawer/CartDrawer';

// Core Eager Pages
import Home from './pages/Home/Home';
import Login from './pages/Auth/Login';
import Register from './pages/Auth/Register';
import AdminLogin from './pages/Auth/AdminLogin';
import BoutiqueLogin from './pages/Auth/BoutiqueLogin';
import ForgotPassword from './pages/Auth/ForgotPassword';
import ProductDetail from './pages/ProductDetail/ProductDetail';
import BoutiqueDirectory from './pages/Boutique/BoutiqueDirectory';
import BoutiqueProfile from './pages/Boutique/BoutiqueProfile';
import SizeGuide from './pages/Info/SizeGuide';
import InfoPage from './pages/Info/InfoPage';
import Cart from './pages/Cart/Cart';
import Orders from './pages/Orders/Orders';
import OrderDetail from './pages/Orders/OrderDetail';
import Wishlist from './pages/Wishlist/Wishlist';
import Checkout from './pages/Checkout/Checkout';
import Profile from './pages/Profile/Profile';
import About from './pages/About/About';
import Careers from './pages/Careers/Careers';
import Contact from './pages/Contact/Contact';
import Terms from './pages/Info/Terms';
import Returns from './pages/Info/Returns';
import Privacy from './pages/Info/Privacy';
import FAQ from './pages/Info/FAQ';
import TrackOrder from './pages/Info/TrackOrder';
import StoreLocator from './pages/Info/StoreLocator';
import NotFound from './pages/NotFound/NotFound';
import Catalogue from './pages/Catalogue/Catalogue';
import Bids from './pages/Bids/Bids';

// Lazy Loaded Heavy Modules (Code-Split)
const VirtualTryOn = lazy(() => import('./pages/VirtualTryOn/VirtualTryOn'));
// /customize page ab sirf bidding flow ke liye (AutoStitch se CONTINUE FOR BIDDING). Navbar/footer se link nahi hai.
const CustomerDashboard = lazy(() => import('./pages/Dashboard/CustomerDashboard'));
const BoutiqueDashboard = lazy(() => import('./pages/Dashboard/BoutiqueDashboard'));
const Customize = lazy(() => import('./pages/Customize/Customize'));
const AutoStitchCustomize = lazy(() => import('./pages/AutoStitchCustomize/AutoStitchCustomize'));
const Chat = lazy(() => import('./pages/Chat/Chat'));
const Recommendations = lazy(() => import('./pages/Recommendations/Recommendations'));
const BoutiqueBids = lazy(() => import('./pages/Boutique/BoutiqueBids'));
const AdminDashboard = lazy(() => import('./pages/Admin/AdminDashboard'));
const UserManagement = lazy(() => import('./pages/Admin/UserManagement'));
const ListingModeration = lazy(() => import('./pages/Admin/ListingModeration'));
const ManageProducts = lazy(() => import('./pages/BoutiqueManage/ManageProducts'));
const BoutiqueOrders = lazy(() => import('./pages/BoutiqueManage/BoutiqueOrders'));
const Analytics = lazy(() => import('./pages/BoutiqueManage/Analytics'));

function ProtectedRoute({ user, allowedRoles, children }) {
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

import { CartProvider } from './context/CartContext';
import { WishlistProvider } from './context/WishlistContext';
import Chatbot from './components/Chatbot/Chatbot';

import { Toaster } from 'react-hot-toast';

import { initSocket, disconnectSocket } from './utils/socket';

// Global Axios Request Interceptor (Guarantees JWT token is sent across cross-domain Vercel/Render requests)
axios.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  config.withCredentials = true;
  return config;
});

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      const stored = localStorage.getItem('user');
      return stored ? JSON.parse(stored) : null;
    } catch { return null; }
  });

  const handleLogin = (userData) => {
    setUser(userData);
    if (userData?._id) {
      initSocket(userData._id);
    }
  };

  const handleLogout = async () => {
    try {
      await axios.post(`${API_URL}/api/auth/logout`, {}, { withCredentials: true });
    } catch (_) { }
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    delete axios.defaults.headers.common['Authorization'];
    disconnectSocket();
    setUser(null);
  };

  useEffect(() => {
    if (user?._id) {
      initSocket(user._id);
    }
    
    // Global Axios interceptor for 401s (Session Expiry - only on critical authenticated endpoints)
    const interceptor = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        const url = error.config?.url || '';
        const isAuthEndpoint = url.includes('/api/auth/login') || url.includes('/api/auth/register') || url.includes('/api/chatbot');
        if (error.response?.status === 401 && !isAuthEndpoint && localStorage.getItem('token')) {
          handleLogout();
        }
        return Promise.reject(error);
      }
    );
    return () => axios.interceptors.response.eject(interceptor);
  }, [user]);

  return (
      <WishlistProvider>
        <CartProvider>
          <Router>
            <Toaster position="top-right" />
            <ScrollToTop />
            <Navbar user={user} onLogout={handleLogout} />
            <CartDrawer />

            <Suspense fallback={
              <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ width: '40px', height: '40px', border: '3px solid #e1e4e8', borderTopColor: '#c5a059', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
              </div>
            }>
              <Routes>
                {/* Public Routes */}
                <Route path="/" element={<Home user={user} />} />
                <Route path="/products/:id" element={<ProductDetail />} />
                <Route path="/try-on" element={<ProtectedRoute user={user}><VirtualTryOn /></ProtectedRoute>} />
                <Route path="/boutiques" element={<BoutiqueDirectory />} />
                <Route path="/boutiques/:id" element={<BoutiqueProfile />} />
                <Route path="/catalogue" element={<Catalogue />} />
                <Route path="/about" element={<About />} />
                <Route path="/careers" element={<Careers />} />
                <Route path="/contact" element={<Contact />} />
                <Route path="/size-guide" element={<SizeGuide />} />
                {/* /customize: bidding flow (AutoStitch -> CONTINUE FOR BIDDING) */}
                <Route path="/customize" element={<ProtectedRoute user={user}><Customize /></ProtectedRoute>} />
                <Route path="/autostitch" element={<AutoStitchCustomize />} />
                <Route path="/chat" element={<ProtectedRoute user={user}><Chat /></ProtectedRoute>} />

                {/* Info Pages */}
                <Route path="/terms" element={<Terms />} />
                <Route path="/privacy" element={<Privacy />} />
                <Route path="/returns" element={<Returns />} />
                <Route path="/shipping" element={<InfoPage />} />
                <Route path="/faq" element={<FAQ />} />
                <Route path="/stores" element={<StoreLocator />} />
                <Route path="/track" element={<TrackOrder />} />

                {/* Auth Routes (redirect if logged in) */}
                <Route path="/login" element={user ? <Navigate to={user.role === 'admin' ? '/admin' : '/dashboard'} replace /> : <Login onLogin={handleLogin} />} />
                <Route path="/register" element={user ? <Navigate to="/dashboard" replace /> : <Register onLogin={handleLogin} />} />
                <Route path="/admin-login" element={user && user.role === 'admin' ? <Navigate to="/admin" replace /> : <AdminLogin onLogin={handleLogin} />} />
                <Route path="/admin/login" element={<Navigate to="/admin-login" replace />} />
                <Route path="/boutique-login" element={user && user.role === 'boutique_owner' ? <Navigate to="/boutique/dashboard" replace /> : <BoutiqueLogin onLogin={handleLogin} />} />
                <Route path="/boutique/login" element={<Navigate to="/boutique-login" replace />} />
                <Route path="/forgot-password" element={user ? <Navigate to="/dashboard" replace /> : <ForgotPassword />} />

                {/* Customer & Marketplace Customization Routes */}
                <Route path="/dashboard" element={
                  <ProtectedRoute user={user}>
                    <CustomerDashboard user={user} onLogout={handleLogout} />
                  </ProtectedRoute>
                } />
                <Route path="/orders" element={<ProtectedRoute user={user}><Orders /></ProtectedRoute>} />
                <Route path="/orders/:id" element={<ProtectedRoute user={user}><OrderDetail /></ProtectedRoute>} />
                <Route path="/wishlist" element={<ProtectedRoute user={user}><Wishlist /></ProtectedRoute>} />
                <Route path="/bids" element={<ProtectedRoute user={user}><Bids /></ProtectedRoute>} />
                <Route path="/cart" element={<Cart />} />
                <Route path="/checkout" element={<ProtectedRoute user={user}><Checkout /></ProtectedRoute>} />
                <Route path="/profile" element={<ProtectedRoute user={user}><Profile user={user} onUpdate={setUser} onLogout={handleLogout} /></ProtectedRoute>} />
                <Route path="/boutique/settings" element={<ProtectedRoute user={user}><Profile user={user} onUpdate={setUser} onLogout={handleLogout} /></ProtectedRoute>} />
                <Route path="/recommendations" element={<ProtectedRoute user={user}><Recommendations /></ProtectedRoute>} />

                {/* Boutique Owner Routes */}
                <Route path="/boutique/dashboard" element={
                  <ProtectedRoute user={user} allowedRoles={['boutique_owner']}>
                    <BoutiqueDashboard user={user} />
                  </ProtectedRoute>
                } />
                <Route path="/boutique/products" element={<ProtectedRoute user={user} allowedRoles={['boutique_owner']}><ManageProducts /></ProtectedRoute>} />
                <Route path="/boutique/products/new" element={<ProtectedRoute user={user} allowedRoles={['boutique_owner']}><ManageProducts /></ProtectedRoute>} />
                <Route path="/boutique/orders" element={<ProtectedRoute user={user} allowedRoles={['boutique_owner']}><BoutiqueOrders /></ProtectedRoute>} />
                <Route path="/boutique/bids" element={<ProtectedRoute user={user} allowedRoles={['boutique_owner']}><BoutiqueBids /></ProtectedRoute>} />
                <Route path="/boutique/bids/:id" element={<ProtectedRoute user={user} allowedRoles={['boutique_owner']}><BoutiqueBids /></ProtectedRoute>} />
                <Route path="/boutique/analytics" element={<ProtectedRoute user={user} allowedRoles={['boutique_owner']}><Analytics /></ProtectedRoute>} />

                {/* Admin Routes */}
                <Route path="/admin" element={<ProtectedRoute user={user} allowedRoles={['admin']}><AdminDashboard /></ProtectedRoute>} />
                <Route path="/admin/users" element={<ProtectedRoute user={user} allowedRoles={['admin']}><UserManagement /></ProtectedRoute>} />
                <Route path="/admin/listings" element={<ProtectedRoute user={user} allowedRoles={['admin']}><ListingModeration /></ProtectedRoute>} />

                {/* 404 */}
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>

            <Chatbot />
            <Footer />
          </Router>
        </CartProvider>
      </WishlistProvider>
  );
}
