import { redirect } from "next/navigation";

export default async function RestaurantePage({ params }: { params: Promise<{ restaurante: string }> }) {
  redirect(`/${(await params).restaurante}/inicio`);
}
