import { ThemeSpace } from "@/components/themespace";
export const metadata = {
  title: "Fonts — ThemeSpace",
  description:
    "Make font packs, find ones you like, and attach them to your themes.",
};
export default function Page() {
  return <ThemeSpace initialView="fonts" />;
}
