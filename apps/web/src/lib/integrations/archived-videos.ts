import { gl, serviceArt } from "@/config/assets";

// The migration stored these MP4s by SHA-256 before it could publish their video catalogs.
export const archivedVideos = new Map<string, { originalKey: string; poster: string }>([
  ["goodluck/videos/education-counselling", {
    originalKey: "originals/video/7da2504d3e43bdaeb7b0af11c5775d4c54ac88ae67dd9d16dc16e910e392cebf",
    poster: serviceArt["education-counselling"].poster,
  }],
  ["goodluck/videos/goodluck-education-loop", {
    originalKey: "originals/video/005280710960c7699dbdec2fb75b38af0680775678029ef76181c09913926319",
    poster: gl.filmPoster,
  }],
  ["goodluck/videos/goodluck-education", {
    originalKey: "originals/video/8a34a73c2e7939f2d8332759e84efc83cee032a3c80cb16fbea708f5e8bd0535",
    poster: gl.filmPoster,
  }],
  ["goodluck/videos/ielts-coaching", {
    originalKey: "originals/video/b4a8653e8f6ca7af8f40ebcc5463ecf1266754bd2a0b43ddd80ac1d6d668019e",
    poster: serviceArt["ielts-coaching"].poster,
  }],
  ["goodluck/videos/scholarship-guidance", {
    originalKey: "originals/video/2eb95c3990d748a3f38f7ad3278b404ecc847aa68c31a92cfcb9ff1e487b6759",
    poster: serviceArt["migration-guidance"].poster,
  }],
  ["goodluck/videos/visa-guidance", {
    originalKey: "originals/video/192da9c48f9493bada157d5e1e922ed6fef2baacf2376a39ded7ee950ebe0987",
    poster: serviceArt["visa-guidance"].poster,
  }],
]);
