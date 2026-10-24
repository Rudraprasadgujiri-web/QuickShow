import React, { useEffect, useRef } from "react";
import { Outlet } from "react-router-dom";
import { useAuth, useUser } from "@clerk/clerk-react";
import AdminNavbar from "../../components/admin/AdminNavbar";
import AdminSidebar from "../../components/admin/AdminSidebar";
import { useAppContext } from "../../context/AppContext";
import Loading from "../../components/Loading";

const Layout = () => {
  const { isAdmin, isAdminLoading, fetchIsAdmin } = useAppContext();
  const { isLoaded: isAuthLoaded, isSignedIn } = useAuth();
  const { isLoaded: isUserLoaded, user } = useUser();
  const checkedUserRef = useRef(null);

  useEffect(() => {
    if (!isAuthLoaded || !isUserLoaded) return;
    const userId = isSignedIn ? user?.id : null;

    if (!userId) {
      checkedUserRef.current = null;
      return;
    }
    if (checkedUserRef.current === userId) return;

    checkedUserRef.current = userId;
    fetchIsAdmin().catch((error) => {
      console.error("Admin verification failed:", error);
    });
  }, [isAuthLoaded, isUserLoaded, isSignedIn, user?.id, fetchIsAdmin]);

  if (!isAuthLoaded || !isUserLoaded) return <Loading />;

  if (!isSignedIn || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black text-white">
        Please sign in to continue.
      </div>
    );
  }

  // Do not render protected content until the initial check finishes.
  if (isAdminLoading) return <Loading />;

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black text-white">
        <div className="text-center">
          <h1 className="text-xl font-semibold">Access denied</h1>
          <p className="mt-2 text-gray-400">
            Your account does not have administrator access.
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <AdminNavbar />
      <div className="flex">
        <AdminSidebar />
        <div className="flex-1 h-[calc(100vh-64px)] overflow-y-auto px-4 py-10 md:px-10">
          <Outlet />
        </div>
      </div>
    </>
  );
};

export default Layout;
