import { PHOTOS } from "@/data/photos.generated";
import { GalleryShell } from "@/components/GalleryShell";

export default function HomePage() {
  return <GalleryShell photos={PHOTOS} />;
}
