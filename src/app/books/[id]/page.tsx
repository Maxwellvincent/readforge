export const dynamic = "force-dynamic";
import { BookReader } from "@/components/books/BookReader";

export default async function BookPage({ params }: { params: Promise<{ id: string }> }) {
  return <BookReader id={(await params).id} />;
}
