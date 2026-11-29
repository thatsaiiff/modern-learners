import AdminLoginPage from "@/app/auth/admin-login/page";

export const metadata = {
  title: "Staff Portal Login — Modern Learners",
};

/**
 * Dedicated hidden URL (`/staff`) for faculty and administrative sign-in.
 * Deliberately not linked from public landing chrome so staff authentication
 * endpoints remain separated from student public CTAs.
 */
export default function StaffLoginPage() {
  return <AdminLoginPage />;
}
