import React, { useEffect } from "react";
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

    useEffect(() => {
        if (!isAuthLoaded || !isUserLoaded) return;

        if (isSignedIn && user) {
            fetchIsAdmin();
        }
    }, [
        isAuthLoaded,
        isUserLoaded,
        isSignedIn,
        user?.id,
        fetchIsAdmin,
    ]);

    if (!isAuthLoaded || !isUserLoaded || isAdminLoading) {
        return <Loading />;
    }

    if (!isSignedIn || !user) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-black text-white">
                Please sign in to continue.
            </div>
        );
    }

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
                <div className="flex-1 px-4 py-10 md:px-10 h-[calc(100vh-64px)] overflow-y-auto">
                    <Outlet />
                </div>
            </div>
        </>
    );
};

export default Layout;