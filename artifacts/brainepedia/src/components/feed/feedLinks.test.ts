import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FeedPostDto } from "../../lib/types/socialFeed";
import { feedDestination } from "./feedLinks";

function announcement(linkUrl: string, professionId: string): FeedPostDto {
  return {
    feedPostId: "post-1",
    postType: "SystemAnnouncement",
    title: "Handover sprint",
    content: "Public mission challenge",
    mediaUrl: null,
    thumbnailUrl: null,
    author: null,
    relatedEntity: { type: "PublicMissionChallenge", id: "challenge-1" },
    professionId,
    topicId: null,
    jobPostingId: null,
    externalJobId: null,
    organisationName: null,
    linkUrl,
    visibility: "Public",
    likeCount: 0,
    commentCount: 0,
    isLikedByCurrentUser: false,
    isFollowedByCurrentUser: false,
    isFollowingAuthor: false,
    publishedAt: "2026-08-01T09:00:00Z",
    createdAt: "2026-08-01T09:00:00Z",
  };
}

describe("challenge feed link", () => {
  it("keeps a published challenge announcement open when its profession is not the viewer's", () => {
    const destination = feedDestination(announcement("/challenges/challenge-1", "nursing-profession"));
    assert.deepEqual(destination, { kind: "internal", href: "/challenges/challenge-1" });
  });
});
