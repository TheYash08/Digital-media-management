import React, { createContext, useContext, useState, useEffect } from 'react';
import api, { request, getStoredToken, setStoredToken } from '../services/api';
import storageService from '../services/storageService';

const AuthContext = createContext(null);

export const DEMO_ACCOUNTS = [
  {
    id: 'emp123',
    role: 'employee',
    name: 'Rahul Patel',
    email: 'rahul.editor@obsidianmedia.test',
    title: 'Senior Video Editor',
    department: 'Video Editing',
    avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
    badge: 'Employee Demo',
    defaultPass: 'password123'
  },
  {
    id: 'mgr123',
    role: 'manager',
    name: 'Amit Verma',
    email: 'amit.manager@obsidianmedia.test',
    title: 'Post-Production Project Leader',
    department: 'Video Production',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
    badge: 'Project Leader Demo',
    defaultPass: 'password123'
  },
  {
    id: 'owner123',
    role: 'owner',
    name: 'Aryan Sharma',
    email: 'owner@obsidianmedia.test',
    title: 'Founder & Creative Director',
    department: 'Management',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    badge: 'Owner Demo',
    defaultPass: 'password123'
  },
  {
    id: 'user_emp_03',
    role: 'employee',
    name: 'Priya Shah',
    email: 'priya.designer@obsidianmedia.test',
    title: 'Brand Identity Designer',
    department: 'Graphic Design',
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
    badge: 'Design Lead',
    defaultPass: 'password123'
  },
  {
    id: 'user_mgr_02',
    role: 'manager',
    name: 'Neha Kapoor',
    email: 'neha.manager@obsidianmedia.test',
    title: 'Design & Visual Strategy Lead',
    department: 'Graphic & Motion',
    avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80',
    badge: 'Design Lead',
    defaultPass: 'password123'
  },
  {
    id: 'user_emp_05',
    role: 'employee',
    name: 'Jay Mehta',
    email: 'jay.motion@obsidianmedia.test',
    title: '2D/3D Motion Designer',
    department: 'Motion Graphics',
    avatar: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=150&auto=format&fit=crop&q=80',
    badge: 'Motion Designer',
    defaultPass: 'password123'
  }
];

// The accounts behind the demo cards on the sign-in page. Everyone shares them,
// so the server refuses changes to their photo, email and password.
const SHARED_DEMO_IDS = ['user_emp_01', 'user_mgr_01', 'user_owner_01'];

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(getStoredToken());
  const [isLoading, setIsLoading] = useState(true);
  const [sessionError, setSessionError] = useState(false);

  // Wake the database as soon as the app opens, so it is ready by the time the
  // user signs in or the dashboard asks for data.
  useEffect(() => {
    fetch('/api/health?db=1').catch(() => {});
  }, []);

  // Check token on mount
  useEffect(() => {
    let isMounted = true;
    const initAuth = async () => {
      const storedToken = getStoredToken();
      if (storedToken) {
        try {
          const res = await api.get('/auth/me');
          if (isMounted) {
            if (res && res.success && res.user) {
              setUser(res.user);
            } else {
              setStoredToken(null);
              setToken(null);
              setUser(null);
            }
          }
        } catch (err) {
          console.warn('Session check failed:', err.message);
          // Only an explicit rejection (expired, invalid or removed account) ends the
          // session; a slow or unreachable server must not log the user out.
          if (isMounted && (err.status === 401 || err.status === 403)) {
            setStoredToken(null);
            setToken(null);
            setUser(null);
          } else if (isMounted) {
            setSessionError(true);
          }
        }
      }
      if (isMounted) {
        setIsLoading(false);
      }
    };

    initAuth();
    return () => {
      isMounted = false;
    };
  }, []);

  const login = async (identifier, password) => {
    try {
      const res = await api.post('/auth/login', { id: identifier, email: identifier, password });
      if (res.success && res.token) {
        setStoredToken(res.token);
        setToken(res.token);
        setUser(res.user);
        return { success: true, user: res.user };
      }
      throw new Error(res.message || 'Login failed');
    } catch (err) {
      return { success: false, message: err.message || 'Login failed' };
    }
  };

  // Other devices are signed out; this one gets a fresh token.
  const changePassword = async (currentPassword, newPassword) => {
    try {
      const res = await api.post('/auth/change-password', { currentPassword, newPassword });
      if (res.token) {
        setStoredToken(res.token);
        setToken(res.token);
      }
      return { success: true, message: res.message };
    } catch (err) {
      return { success: false, message: err.message || 'Could not change your password.' };
    }
  };

  const forgotPassword = async (email) => {
    try {
      const res = await api.post('/auth/forgot-password', { email });
      return { success: true, message: res.message };
    } catch (err) {
      return { success: false, message: err.message || 'That did not work. Try again.' };
    }
  };

  // Your account as it is now, after something changed outside this page.
  const refreshUser = async () => {
    if (!getStoredToken()) return;
    try {
      const res = await api.get('/auth/me');
      if (res.user) setUser(res.user);
    } catch { /* the next page load checks again */ }
  };

  const signup = async (data) => {
    try {
      const res = await api.post('/auth/signup', data);
      if (res.success && res.token) {
        setStoredToken(res.token);
        setToken(res.token);
        setUser(res.user);
        return { success: true, user: res.user };
      }
      throw new Error(res.message || 'Sign up failed');
    } catch (err) {
      return { success: false, message: err.message || 'Sign up failed' };
    }
  };

  // Joining a team from an invite link signs the new member straight in.
  const acceptInvite = async (inviteToken, data) => {
    try {
      const res = await api.post(`/invites/accept/${encodeURIComponent(inviteToken)}`, data);
      if (res.success && res.token) {
        setStoredToken(res.token);
        setToken(res.token);
        setUser(res.user);
        return { success: true, user: res.user };
      }
      throw new Error(res.message || 'Could not join the team');
    } catch (err) {
      return { success: false, message: err.message || 'Could not join the team' };
    }
  };

  const updateProfile = async (data) => {
    try {
      const res = await api.patch('/auth/me', data);
      if (res.success) {
        setUser(res.user);
        return { success: true, message: res.message, user: res.user };
      }
      throw new Error(res.message || 'Could not save your profile');
    } catch (err) {
      return { success: false, message: err.message || 'Could not save your profile' };
    }
  };

  const changePhoto = async (send) => {
    try {
      const res = await send();
      setUser(res.user);
      return { success: true, message: res.message };
    } catch (err) {
      return { success: false, message: err.message || 'Could not save your photo' };
    }
  };
  const savePhoto = (blob) => changePhoto(() => request('/auth/me/photo', { method: 'PUT', body: blob, headers: { 'Content-Type': blob.type } }));
  const removePhoto = () => changePhoto(() => api.delete('/auth/me/photo'));

  const logout = () => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    storageService.forget(); // the next account has its own
  };

  const value = {
    user,
    token,
    isAuthenticated: !!user,
    isLoading,
    sessionError,
    login,
    signup,
    acceptInvite,
    updateProfile,
    changePassword,
    forgotPassword,
    refreshUser,
    savePhoto,
    removePhoto,
    isSharedDemo: SHARED_DEMO_IDS.includes(user?.id),
    logout,
    isOwner: user?.role === 'owner',
    isManager: user?.role === 'manager',
    isEmployee: user?.role === 'employee'
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
