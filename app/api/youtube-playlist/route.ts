
import { NextRequest, NextResponse } from "next/server";

interface YouTubePlaylistItem {
  snippet?: {
    title?: string;
    description?: string;
    position?: number;
    resourceId?: {
      videoId?: string;
    };
    thumbnails?: {
      medium?: { url: string };
      high?: { url: string };
      default?: { url: string };
    };
  };
  contentDetails?: {
    videoId?: string;
  };
}

interface YouTubeVideo {
  id: string;
  contentDetails?: {
    duration?: string;
  };
}

function getPlaylistId(input: string): string | null {
  try {
    const url = new URL(input);

    const playlistId = url.searchParams.get("list");

    if (playlistId) {
      return playlistId;
    }

    // Also allow a playlist ID pasted directly.
    if (/^[A-Za-z0-9_-]{10,}$/.test(input)) {
      return input;
    }

    return null;
  } catch {
    return /^[A-Za-z0-9_-]{10,}$/.test(input)
      ? input
      : null;
  }
}

function durationToMinutes(duration: string): number {
  const match = duration.match(
    /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/
  );

  if (!match) return 0;

  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);

  return hours * 60 + minutes + seconds / 60;
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.YOUTUBE_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "YouTube API key is not configured." },
        { status: 500 }
      );
    }

    const body = await req.json();
    const playlistUrl = body.playlistUrl;

    if (
      typeof playlistUrl !== "string" ||
      !playlistUrl.trim()
    ) {
      return NextResponse.json(
        { error: "Please provide a YouTube playlist URL." },
        { status: 400 }
      );
    }

    const playlistId = getPlaylistId(playlistUrl.trim());

    if (!playlistId) {
      return NextResponse.json(
        { error: "Invalid YouTube playlist URL or ID." },
        { status: 400 }
      );
    }

    const baseUrl =
      "https://www.googleapis.com/youtube/v3";

    const playlistItems: YouTubePlaylistItem[] = [];
    let nextPageToken = "";

    // Retrieve up to 500 playlist lessons.
    for (let page = 0; page < 10; page++) {
      const params = new URLSearchParams({
        part: "snippet,contentDetails",
        playlistId,
        maxResults: "50",
        key: apiKey,
      });

      if (nextPageToken) {
        params.set("pageToken", nextPageToken);
      }

      const response = await fetch(
        `${baseUrl}/playlistItems?${params.toString()}`,
        { cache: "no-store" }
      );

      const data = await response.json();

      if (!response.ok) {
        return NextResponse.json(
          {
            error:
              data?.error?.message ||
              "Could not retrieve this playlist.",
          },
          { status: response.status }
        );
      }

      playlistItems.push(...(data.items || []));

      nextPageToken = data.nextPageToken || "";

      if (!nextPageToken) break;
    }

    const videoIds = playlistItems
      .map(
        (item) =>
          item.contentDetails?.videoId ||
          item.snippet?.resourceId?.videoId
      )
      .filter((id): id is string => Boolean(id));

    if (videoIds.length === 0) {
      return NextResponse.json(
        { error: "No videos were found in this playlist." },
        { status: 404 }
      );
    }

    const videoDetails = new Map<string, YouTubeVideo>();

    // YouTube videos.list accepts up to 50 IDs per request.
    for (let i = 0; i < videoIds.length; i += 50) {
      const batch = videoIds.slice(i, i + 50);

      const params = new URLSearchParams({
        part: "contentDetails",
        id: batch.join(","),
        key: apiKey,
      });

      const response = await fetch(
        `${baseUrl}/videos?${params.toString()}`,
        { cache: "no-store" }
      );

      const data = await response.json();

      if (!response.ok) {
        return NextResponse.json(
          {
            error:
              data?.error?.message ||
              "Could not retrieve video durations.",
          },
          { status: response.status }
        );
      }

      for (const video of data.items || []) {
        videoDetails.set(video.id, video);
      }
    }

    const lessons = playlistItems
      .map((item, index) => {
        const videoId =
          item.contentDetails?.videoId ||
          item.snippet?.resourceId?.videoId;

        if (!videoId) return null;

        const video = videoDetails.get(videoId);
        const duration = video?.contentDetails?.duration || "PT0S";

        return {
          id: videoId,
          title: item.snippet?.title || "Untitled lesson",
          description: item.snippet?.description || "",
          position: item.snippet?.position ?? index,
          duration: durationToMinutes(duration),
          thumbnail:
            item.snippet?.thumbnails?.high?.url ||
            item.snippet?.thumbnails?.medium?.url ||
            item.snippet?.thumbnails?.default?.url ||
            `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
          videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
        };
      })
      .filter(Boolean);

    return NextResponse.json({
      playlistId,
      lessons,
      totalLessons: lessons.length,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Something went wrong.";

    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}
