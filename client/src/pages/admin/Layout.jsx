
import React, { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useAuth, useUser } from "@clerk/clerk-react";

import AdminNavbar from "../../components/admin/AdminNavbar";
import AdminSidebar from "../../components/admin/AdminSidebar";
import { useAppContext } from "../../context/AppContext";
import Loading from "../../components/Loading";

const Layout = () => {
  const {
    isAdmin,
    isAdminLoading,
    fetchIsAdmin,
  } = useAppContext();

  const {
    isLoaded: isAuthLoaded,
    isSignedIn,
  } = useAuth();

  const {
    isLoaded: isUserLoaded,
    user,
  } = useUser();

  const location = useLocation();
  const checkedUserRef = useRef(null);

  // ==========================================
  // VERIFY ADMIN ACCESS
  // ==========================================

  useEffect(() => {
    if (!isAuthLoaded || !isUserLoaded) return;

    const userId = isSignedIn
      ? user?.id
      : null;

    if (!userId) {
      checkedUserRef.current = null;
      return;
    }

    if (checkedUserRef.current === userId) {
      return;
    }

    checkedUserRef.current = userId;

    Promise.resolve()
      .then(() => fetchIsAdmin())
      .catch((error) => {
        checkedUserRef.current = null;

        console.error(
          "Admin verification failed:",
          error
        );
      });
  }, [
    isAuthLoaded,
    isUserLoaded,
    isSignedIn,
    user?.id,
    fetchIsAdmin,
  ]);

  // ==========================================
  // AUTHENTICATION LOADING
  // ==========================================

  if (!isAuthLoaded || !isUserLoaded) {
    return <Loading />;
  }

  // ==========================================
  // USER NOT SIGNED IN
  // ==========================================

  if (!isSignedIn || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-4 text-white">
        <div className="text-center">
          <h1 className="text-xl font-semibold">
            Authentication Required
          </h1>

          <p className="mt-2 text-gray-400">
            Please sign in to continue.
          </p>
        </div>
      </div>
    );
  }

  // ==========================================
  // ADMIN VERIFICATION LOADING
  // ==========================================

  if (isAdminLoading) {
    return <Loading />;
  }

  // ==========================================
  // ACCESS DENIED
  // ==========================================

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-4 text-white">
        <div className="text-center">
          <h1 className="text-xl font-semibold">
            Access denied
          </h1>

          <p className="mt-2 text-gray-400">
            Your account does not have
            administrator access.
          </p>
        </div>
      </div>
    );
  }

  // ==========================================
  // ADMIN DASHBOARD LAYOUT
  // ==========================================

  const isProfilePage =
    location.pathname === "/admin/profile";

  return (
    <div className="min-h-screen bg-[#090909] text-white">
      {/* ADMIN NAVBAR */}
      <AdminNavbar />

      <div className="flex min-h-[calc(100vh-64px)]">
        {/* ADMIN SIDEBAR */}
        <AdminSidebar />

        {/* MAIN CONTENT */}
        <main
          className={`
            min-w-0
            flex-1
            h-[calc(100vh-64px)]
            overflow-y-auto
            ${
              isProfilePage
                ? "px-0 py-0"
                : "px-4 py-10 md:px-10"
            }
          `}
        >
          {/* All admin pages, including profile */}
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default Layout;
