import type { Metadata } from "next";
import { Dashboard } from "@/components/dashboard/dashboard";

export const metadata: Metadata = { title: "Dashboard" };

// What's uploaded, what's waiting for review, what happened lately.
export default function DashboardPage() {
  return <Dashboard />;
}
