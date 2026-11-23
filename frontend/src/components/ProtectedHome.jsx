import { useEffect } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { getCurrentUser, ROLE_HOME } from '../api/auth';


const ProtectedHome = () => {
  const navigate = useNavigate();
  const user = getCurrentUser();

  useEffect(() => {
    // If user is logged in, redirect to their dashboard
    if (user && user.role) {
      const role = typeof user.role === 'object' ? user.role.value : user.role;
      const redirectPath = ROLE_HOME[role] || '/login';
      navigate(redirectPath, { replace: true });
    }
  }, [user, navigate]);

  // If no user is logged in, redirect to login
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // While redirecting, show nothing (or a loader)
  return null;
};

export default ProtectedHome;