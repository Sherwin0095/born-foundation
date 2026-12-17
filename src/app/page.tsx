import { redirect } from "next/navigation";
import { getCurrentCareUser } from "@/lib/care/server/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentCareUser();
  if (user) {
    redirect("/care");
  }
  redirect("/login");
}
