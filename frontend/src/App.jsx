import React from 'react'
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from './context/AuthContext'
import Navbar from './components/Navbar'
import LiquidBackground from './components/LiquidBackground'
import Home from './pages/Home'
import Login from './pages/Login'
import Register from './pages/Register'

function App() {
  return (
    <Router>
      <AuthProvider>
        <div className="min-h-screen relative flex flex-col font-sans selection:bg-cyan-500 selection:text-white">
          {/* Animated Liquid Glass Background Orbs */}
          <LiquidBackground />

          <Toaster
            position="top-center"
            toastOptions={{
              duration: 3500,
              style: {
                background: 'rgba(15, 23, 42, 0.85)',
                color: '#fff',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                boxShadow: '0 10px 30px -5px rgba(0, 0, 0, 0.5)',
                fontFamily: 'Vazirmatn, sans-serif',
                borderRadius: '1rem',
                fontSize: '0.875rem',
              },
            }}
          />

          <Navbar />

          <main className="flex-1 pb-12">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
            </Routes>
          </main>
        </div>
      </AuthProvider>
    </Router>
  )
}

export default App
