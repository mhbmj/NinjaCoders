import LoadingDots from './components/LoadingDots'
import React from 'react'
import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import MainLayout from './components/MainLayout'
import AccountLayout from './components/AccountLayout'
import ResourceDetail from './pages/ResourceDetail'
import ProtectedRoute from './components/ProtectedRoute'
import Home from './pages/Home'
import Catalog from './pages/Catalog'
import Login from './pages/Login'
import Register from './pages/Register'
import ForgotPassword from './pages/ForgotPassword'
import CreateResource from './pages/CreateResource'
import Dashboard from './pages/Dashboard'
import DashboardLayout from './components/DashboardLayout'
import ManageUsers from './pages/ManageUsers'
import ManageSubscriptions from './pages/ManageSubscriptions'
import ManageResources from './pages/ManageResources'
import EditResource from './pages/EditResource'
import Subscriptions from './pages/Subscriptions'

const ManageCollections = React.lazy(() => import('./pages/ManageCollections'))
const ManagePermissions = React.lazy(() => import('./pages/ManagePermissions'))
const OnlineReader = React.lazy(() => import('./pages/OnlineReader'))
const AdminReports = React.lazy(() => import('./pages/AdminReports'))
const Profile = React.lazy(() => import('./pages/Profile'))
const MyLibrary = React.lazy(() => import('./pages/MyLibrary'))
const Favorites = React.lazy(() => import('./pages/Favorites'))

function App() {
  return (
    <Router>
      <ThemeProvider>
        <AuthProvider>
          <MainLayout>
            <Routes>
              <Route path="/resources" element={<Catalog />} />
              <Route path="/resources/:id" element={<ResourceDetail />} />
              <Route path="/resources/:id/read" element={
                <ProtectedRoute allowedRoles={['MEMBER', 'RESEARCHER', 'LIBRARIAN', 'ADMIN']}>
                  <React.Suspense fallback={<LoadingDots label="در حال بارگذاری کتاب‌خوان…" />}>
                    <OnlineReader />
                  </React.Suspense>
                </ProtectedRoute>
              } />
              <Route path="/" element={<Home />} />
              <Route element={<AccountLayout />}>
                <Route path="/subscriptions" element={<Subscriptions />} />
                <Route path="/my-library" element={
                  <ProtectedRoute allowedRoles={['MEMBER', 'RESEARCHER', 'LIBRARIAN', 'ADMIN']}>
                    <React.Suspense fallback={<LoadingDots label="در حال دریافت کتابخانه…" />}>
                      <MyLibrary />
                    </React.Suspense>
                  </ProtectedRoute>
                } />
                <Route path="/my-library/favorites" element={
                  <ProtectedRoute allowedRoles={['MEMBER', 'RESEARCHER', 'LIBRARIAN', 'ADMIN']}>
                    <React.Suspense fallback={<LoadingDots label="در حال دریافت علاقه‌مندی‌ها…" />}>
                      <Favorites />
                    </React.Suspense>
                  </ProtectedRoute>
                } />
                <Route path="/my-library/profile" element={
                  <ProtectedRoute allowedRoles={['MEMBER', 'RESEARCHER', 'LIBRARIAN', 'ADMIN']}>
                    <React.Suspense fallback={<LoadingDots label="در حال دریافت پروفایل…" />}>
                      <Profile />
                    </React.Suspense>
                  </ProtectedRoute>
                } />
              </Route>
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/dashboard" element={
                <ProtectedRoute allowedRoles={['LIBRARIAN', 'ADMIN']}>
                  <DashboardLayout />
                </ProtectedRoute>
              }>
                <Route index element={<Dashboard />} />
                {['reports', 'audit-logs'].map(path => (
                  <Route key={path} path={path} element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <React.Suspense fallback={<LoadingDots />}>
                        <AdminReports audit={path === 'audit-logs'} />
                      </React.Suspense>
                    </ProtectedRoute>
                  } />
                ))}
                <Route path="collections" element={
                  <React.Suspense fallback={<LoadingDots label="در حال بارگذاری…" />}>
                    <ManageCollections />
                  </React.Suspense>
                } />
                <Route path="permissions" element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <React.Suspense fallback={<LoadingDots />}>
                      <ManagePermissions />
                    </React.Suspense>
                  </ProtectedRoute>
                } />
                <Route path="subscriptions" element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <ManageSubscriptions />
                  </ProtectedRoute>
                } />
                <Route path="users" element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <ManageUsers />
                  </ProtectedRoute>
                } />
                <Route path="resources" element={<ManageResources />} />
                <Route path="resources/new" element={<EditResource />} />
                <Route path="resources/:id/edit" element={<EditResource />} />
              </Route>
              {/* TASK-FE-05: ثبت منبع فقط برای کتابدار و مدیر کل */}
              <Route
                path="/create-resource"
                element={
                  <ProtectedRoute allowedRoles={['LIBRARIAN', 'ADMIN']}>
                    <CreateResource />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={
                <section dir="rtl" className="glass-card mx-auto my-12 max-w-lg space-y-5 p-6 text-center">
                  <h1 className="text-2xl font-black">۴۰۴ — صفحه پیدا نشد</h1>
                  <p>نشانی را بررسی کنید یا از کاتالوگ شروع کنید.</p>
                  <Link to="/resources" className="glass-btn-primary">بازگشت به کاتالوگ</Link>
                </section>
              } />
            </Routes>
          </MainLayout>
        </AuthProvider>
      </ThemeProvider>
    </Router>
  )
}

export default App
