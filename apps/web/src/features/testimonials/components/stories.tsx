import { img } from "@/config/assets";
import { listSuccessStories, type SuccessStory } from "@/features/testimonials/queries";
import type { GoogleRating } from "@/features/settings/queries";
import { Appear } from "@/components/ui/appear";
import { PillButton } from "@/components/ui/button";
import { Badge, SectionBg, Ticker } from "@/components/ui/bits";
import { loadText } from "@/features/site-text/queries";
import { Img } from "@/components/ui/img";
import { Stars5 } from "@/components/ui/icons";
import { ImageDialog } from "@/components/ui/image-dialog";

// The success-story graphics carry their own text, so each sits on a plain white plate and nothing else is added.


function StoryCard({ s, tilt }: { s: SuccessStory; tilt: number }) {
  return (
    <div
      style={{ rotate: `${tilt}deg` }}
      className="shrink-0 rounded-[18px] bg-white p-2 shadow-[0_18px_40px_-18px_rgba(29,29,29,0.25)] ring-1 ring-hairline transition-transform duration-300 hover:-translate-y-2 hover:!rotate-0 md:rounded-[22px] md:p-[10px]"
    >
      <ImageDialog src={s.image} alt={s.alt} className="size-[180px] overflow-clip rounded-[12px] bg-surface md:size-[250px] md:rounded-[14px] lg:size-[290px] lg:rounded-[16px]">
        <Img src={s.image} alt={s.alt} sizes="(min-width: 1200px) 290px, (min-width: 810px) 250px, 180px" className="size-full object-cover" loading="eager" fetchPriority="low" decoding="async" />
      </ImageDialog>
    </div>
  );
}

export async function Stories({ googleRating }: { googleRating: GoogleRating }) {
  const [stories, t] = await Promise.all([listSuccessStories(), loadText()]);
  return (
    <section id="success-stories" className="flex w-full flex-col items-center">
      <div className="pb-section relative w-full overflow-clip bg-white pt-[60px] md:pt-[100px]">
        <SectionBg src={img.storiesBg} top bottom soft position="50% 50%" />
        <div className="relative z-[1] flex w-full flex-col items-center gap-[30px] md:gap-10 lg:gap-[60px]">
          <Appear className="container-x flex flex-col gap-6 md:flex-row md:items-end md:justify-between md:gap-10">
            <div className="flex max-w-[620px] flex-col items-start gap-[10px]">
              <Badge tone="white" className="ring-1 ring-hairline">{t("home.stories.badge", "Success stories")}</Badge>
              <h2 className="t-h2">{t("home.stories.title", "Highly recommended")}</h2>
              <p className="t-body text-muted">{t("home.stories.lead", "Visa grants and reviews shared by our clients.")}</p>
            </div>
            <div className="flex items-center gap-4 rounded-[20px] bg-white p-4 ring-1 ring-hairline md:gap-5 md:rounded-[24px] md:p-5">
              <span className="t-stat">{googleRating.score}</span>
              <div className="flex flex-col gap-[6px]">
                <Stars5 role="img" aria-label="Five stars" className="h-[16px] w-[97px]" />
                <p className="t-small text-muted">{t("home.stories.rating", "from {count} Google reviews").replace("{count}", String(googleRating.count))}</p>
              </div>
            </div>
          </Appear>

          {stories.length > 0 ? (
            <Appear delay={0.1} className="w-full">
              <Ticker gap={40} speed={220} className="w-full py-4">
                {stories.map((s, i) => (
                  <StoryCard key={s.id} s={s} tilt={i % 2 ? 2.5 : -2.5} />
                ))}
              </Ticker>
            </Appear>
          ) : null}

          <Appear delay={0.2}>
            <PillButton href="/success-stories" tone="dark">
              {t("home.stories.cta", "All success stories")}
            </PillButton>
          </Appear>
        </div>
      </div>
    </section>
  );
}
