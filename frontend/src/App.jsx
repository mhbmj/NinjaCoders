import React from 'react'
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import Navbar from './components/Navbar'
import LiquidBackground from './components/LiquidBackground'
feature/resource-catalog
import ResourceDetail from './pages/ResourceDetail'

import ProtectedRoute from './components/ProtectedRoute'
develop
import Home from './pages/Home'
import Login from './pages/Login'
import Register from './pages/Register'
import ForgotPassword from './pages/ForgotPassword'
import CreateResource from './pages/CreateResource'

function App() {
  return (
    <Router>
      <ThemeProvider>
        <AuthProvider>
          <div className="min-h-screen relative flex flex-col font-sans selection:bg-blue-500 selection:text-white dark:selection:bg-cyan-500 transition-colors duration-300">
            {/* Animated Liquid Glass Background Orbs */}
            <LiquidBackground />

            <Toaster
              position="top-center"
              toastOptions={{
                duration: 3500,
                style: {
                  background: 'rgba(15, 23, 42, 0.9)',
                  color: '#fff',
                  backdropFilter: 'blur(16px)',
                  WebkitBackdropFilter: 'blur(16px)',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  boxShadow: '0 10px 30px -5px rgba(0, 0, 0, 0.3)',
                  fontFamily: 'Vazirmatn, sans-serif',
                  borderRadius: '1rem',
                  fontSize: '0.875rem',
                },
              }}
            />

            <Navbar />

            <main className="flex-1 pb-12">
              <Routes>
                <Route path="/resources/:id" element={<ResourceDetail />} />
                <Route path="/" element={<Home />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                {/* TASK-FE-05: ثبت منبع فقط برای کتابدار و مدیر کل */}
                <Route
                  path="/create-resource"
                  element={
                    <ProtectedRoute allowedRoles={['LIBRARIAN', 'ADMIN']}>
                      <CreateResource />
                    </ProtectedRoute>
                  }
                />
              </Routes>
            </main>
          </div>
        </AuthProvider>
      </ThemeProvider>
    </Router>
  )
}

export default App
