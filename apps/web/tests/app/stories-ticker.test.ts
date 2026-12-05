import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { Stories } from "@/features/testimonials/components/stories";
import { listSuccessStories } from "@/features/testimonials/queries";

vi.mock("@/features/testimonials/queries", () => ({ listSuccessStories: vi.fn() }));
vi.mock("@/features/site-text/queries", () => ({
  loadText: async () => (_key: string, fallback: string) => fallback,
}));
vi.mock("@/components/ui/button", () => ({ PillButton: () => null }));

test("posters in both ticker copies can load before they enter the viewport", async () => {
  const stories = Array.from({ length: 12 }, (_, i) => ({
    id: String(i),
    image: `/images/success-stories/story-${i}.webp`,
    alt: `Story ${i}`,
  }));
  vi.mocked(listSuccessStories).mockResolvedValue(stories);
  const html = renderToStaticMarkup(await Stories({ googleRating: { score: "5", count: 139 } }));
  const images = html.match(/<img\b[^>]*>/g) ?? [];

  for (const story of stories) {
    const copies = images.filter((image) => image.includes(`alt="${story.alt}"`));
    expect(copies).toHaveLength(2);
    for (const image of copies) {
      expect(image).toMatch(/\ssrc="[^"]+"/);
      expect(image).not.toContain('loading="lazy"');
    }
  }
});
