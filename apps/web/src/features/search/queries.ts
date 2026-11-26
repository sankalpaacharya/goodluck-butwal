import { and, asc, desc, eq, or, sql, type SQL } from "drizzle-orm";
import { caseInsensitiveContains } from "@/lib/database/search";
import { db } from "@/lib/database";
import {
  courses,
  destinations,
  events,
  institutions,
  mediaAssets,
  postCategories,
  posts,
  services,
} from "@goodluck/db/schema";
import { LEVELS } from "@/features/courses/filters";
import { eventTypeLabels } from "@/config/content-meta";
import { destinationArt, serviceArt } from "@/config/assets";
import { assetUrl, mediaUrl, type MediaRow } from "@/lib/utils/media-url";
import { groupHits, searchTerm, type SearchGroup, type SearchKind } from "@/features/search/query";

const PER_GROUP = 12;

const media = {
  kind: mediaAssets.kind,
  staticPath: mediaAssets.staticPath,
  cloudinaryPublicId: mediaAssets.cloudinaryPublicId,
};

const noMedia = {
  kind: sql<"static" | "cloudinary" | "r2" | null>`null`.as("kind"),
  staticPath: sql<string | null>`null`.as("static_path"),
  cloudinaryPublicId: sql<string | null>`null`.as("cloudinary_public_id"),
};

const day = (value: SQL) => sql<string>`substr(${value}, 1, 10)`.as("on");

const levelLabel = (level: string | null) =>
  LEVELS.find((l) => l.value === level)?.label ?? "";

const serviceLabels: Record<string, string> = {
  education: "Education",
  study_abroad: "Study abroad",
  test_prep: "Test preparation",
  migration: "Migration",
};

const href: Record<SearchKind, (slug: string) => string> = {
  courses: (slug) => `/courses/${slug}`,
  institutions: (slug) => `/institutions/${slug}`,
  posts: (slug) => `/news/${slug}`,
  destinations: (slug) => `/destinations/${slug}`,
  services: (slug) => `/services/${slug}`,
  events: (slug) => `/events/${slug}`,
};

const categoryLabel: Record<SearchKind, (raw: string | null) => string> = {
  courses: (raw) => levelLabel(raw),
  institutions: (raw) => raw ?? "",
  posts: (raw) => raw ?? "",
  destinations: (raw) => raw ?? "",
  services: (raw) => serviceLabels[raw ?? ""] ?? "",
  events: (raw) => eventTypeLabels[(raw ?? "") as keyof typeof eventTypeLabels] ?? "",
};

// News cards on the search page are wider than the rest, so their artwork is asked for larger.
const imageWidth = (kind: SearchKind) => (kind === "posts" ? 960 : 640);

function hitImage(kind: SearchKind, slug: string, row: MediaRow) {
  if (kind === "destinations") return assetUrl(destinationArt[slug]?.card ?? "", 640);
  if (kind === "services") return assetUrl(serviceArt[slug]?.image ?? "", 640);
  return mediaUrl(row, imageWidth(kind));
}

export async function search(raw: string | string[] | undefined): Promise<SearchGroup[]> {
  const term = searchTerm(raw);
  if (!term) return [];

  const groups = await Promise.all([
    db
      .select({
        hitKind: sql<SearchKind>`'courses'`.as("hit_kind"),
        slug: courses.slug,
        title: sql<string>`${courses.name}`.as("title"),
        excerpt: sql<string | null>`${institutions.name}`.as("excerpt"),
        category: sql<string | null>`${courses.qualificationLevel}`.as("category"),
        on: day(sql`coalesce(${courses.publishedAt}, ${courses.createdAt})`),
        ...media,
      })
      .from(courses)
      .innerJoin(institutions, eq(courses.institutionId, institutions.id))
      .leftJoin(mediaAssets, eq(institutions.logoId, mediaAssets.id))
      .where(
        and(
          eq(courses.status, "published"),
          eq(institutions.status, "published"),
          or(caseInsensitiveContains(courses.name, term.q), caseInsensitiveContains(institutions.name, term.q), caseInsensitiveContains(courses.country, term.q)),
        ),
      )
      .orderBy(asc(courses.name), asc(courses.slug))
      .limit(PER_GROUP),

    db
      .select({
        hitKind: sql<SearchKind>`'institutions'`.as("hit_kind"),
        slug: institutions.slug,
        title: sql<string>`${institutions.name}`.as("title"),
        excerpt: sql<string | null>`case when nullif(${institutions.city}, '') is null then coalesce(${institutions.country}, '') when nullif(${institutions.country}, '') is null then ${institutions.city} else ${institutions.city} || ', ' || ${institutions.country} end`.as("excerpt"),
        category: sql<string | null>`coalesce(${destinations.name}, ${institutions.country})`.as("category"),
        on: day(sql`coalesce(${institutions.publishedAt}, ${institutions.createdAt})`),
        ...media,
      })
      .from(institutions)
      .leftJoin(destinations, eq(institutions.destinationId, destinations.id))
      .leftJoin(mediaAssets, eq(institutions.logoId, mediaAssets.id))
      .where(
        and(
          eq(institutions.status, "published"),
          or(
            caseInsensitiveContains(institutions.name, term.q),
            caseInsensitiveContains(institutions.city, term.q),
            caseInsensitiveContains(institutions.country, term.q),
          ),
        ),
      )
      .orderBy(asc(institutions.name), asc(institutions.slug))
      .limit(PER_GROUP),

    db
      .select({
        hitKind: sql<SearchKind>`'posts'`.as("hit_kind"),
        slug: posts.slug,
        title: sql<string>`${posts.title}`.as("title"),
        excerpt: sql<string | null>`${posts.excerpt}`.as("excerpt"),
        category: sql<string | null>`${postCategories.name}`.as("category"),
        on: day(sql`coalesce(${posts.publishedAt}, ${posts.createdAt})`),
        ...media,
      })
      .from(posts)
      .leftJoin(postCategories, eq(posts.categoryId, postCategories.id))
      .leftJoin(mediaAssets, eq(posts.bannerImageId, mediaAssets.id))
      .where(
        and(eq(posts.status, "published"), or(caseInsensitiveContains(posts.title, term.q), caseInsensitiveContains(posts.excerpt, term.q))),
      )
      .orderBy(sql`${posts.publishedAt} desc nulls first`, asc(posts.slug))
      .limit(PER_GROUP),

    db
      .select({
        hitKind: sql<SearchKind>`'destinations'`.as("hit_kind"),
        slug: destinations.slug,
        title: sql<string>`${destinations.name}`.as("title"),
        excerpt: sql<string | null>`${destinations.tagline}`.as("excerpt"),
        category: sql<string | null>`${destinations.name}`.as("category"),
        on: day(sql`coalesce(${destinations.publishedAt}, ${destinations.createdAt})`),
        ...noMedia,
      })
      .from(destinations)
      .where(
        and(
          eq(destinations.status, "published"),
          // A destination without its own page routes to the booking form, so it is not a result.
          eq(destinations.hasPage, true),
          or(caseInsensitiveContains(destinations.name, term.q), caseInsensitiveContains(destinations.tagline, term.q)),
        ),
      )
      .orderBy(asc(destinations.sortOrder), asc(destinations.slug))
      .limit(PER_GROUP),

    db
      .select({
        hitKind: sql<SearchKind>`'services'`.as("hit_kind"),
        slug: services.slug,
        title: sql<string>`${services.name}`.as("title"),
        excerpt: sql<string | null>`${services.summary}`.as("excerpt"),
        category: sql<string | null>`${services.category}`.as("category"),
        on: day(sql`coalesce(${services.publishedAt}, ${services.createdAt})`),
        ...noMedia,
      })
      .from(services)
      .where(
        and(
          eq(services.status, "published"),
          or(caseInsensitiveContains(services.name, term.q), caseInsensitiveContains(services.summary, term.q)),
        ),
      )
      .orderBy(asc(services.sortOrder), asc(services.slug))
      .limit(PER_GROUP),

    db
      .select({
        hitKind: sql<SearchKind>`'events'`.as("hit_kind"),
        slug: events.slug,
        title: sql<string>`${events.title}`.as("title"),
        excerpt: sql<string | null>`${events.summary}`.as("excerpt"),
        category: sql<string | null>`${events.eventType}`.as("category"),
        on: day(sql`${events.startsAt}`),
        ...media,
      })
      .from(events)
      .leftJoin(mediaAssets, eq(events.coverImageId, mediaAssets.id))
      .where(
        and(
          eq(events.status, "published"),
          or(caseInsensitiveContains(events.title, term.q), caseInsensitiveContains(events.summary, term.q)),
        ),
      )
      .orderBy(desc(events.startsAt), asc(events.slug))
      .limit(PER_GROUP),
  ]);

  return groupHits(
    groups.flat().map((row) => {
      const kind = row.hitKind;
      return {
        kind,
        href: href[kind](row.slug),
        article: {
          slug: row.slug,
          title: row.title,
          date: row.on,
          category: categoryLabel[kind](row.category),
          image: hitImage(kind, row.slug, row),
          excerpt: row.excerpt ?? "",
        },
      };
    }),
  );
}
