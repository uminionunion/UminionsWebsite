import CameraButtons from "../../components/CameraButtons"; // 22.058
import React, { useState, useEffect, useRef, useCallback } from "react";
import MainUhubFeatureV001ForUserProfileModal from "./MainUhubFeatureV001ForUserProfileModal";
import { useAuth } from "../../hooks/useAuth";
import { useMemeMute } from "../../lib/media-sound";
import { Volume2, VolumeX, Share2, Flag } from "lucide-react";
import ReportDialog from "../friends/ReportDialog"; // 22.057: MemeBox Report button (app review)
import { peekSharedPost, clearSharedPost, sharePost, shareResultText } from "../../lib/post-share"; // 22.052 (Salem): Share on every post
import { trackMemeBox, trackMemeView } from "../../lib/site-monitor"; // 13.046: MemeBox page in the Traffic window

// Posts the main MemeBox has shown this page visit, so a restored MemeBox can skip them.
const mainMemeBoxShownPostIds = new Set();

// 13.046: every MemeBox counts its clicks under "MemeBox" in the Traffic window (display: contents keeps the layout unchanged).
export default function TheMemeBoxImplementation001(props) {
  return <div data-track-area="MemeBox" style={{ display: "contents" }}><TheMemeBoxImplementation001Inner {...props} /></div>;
}

function TheMemeBoxImplementation001Inner({ postSource = "all", embedded = false, showExternalUploadButton = false, hideFooter = false, randomStart = false }) {
  const { user: sharedUser } = useAuth();
  const isUploadTitleOptional = sharedUser?.id === 3;
  const { muted: memeMuted, setMuted: setMemeMuted, owner: memeSoundOwner } = useMemeMute(sharedUser?.id);
  // 22.057 (app review, Apple 1.2 / Google Play user content): logged-in members can report a MemeBox post (and block its poster).
  const [reportTarget, setReportTarget] = useState(null);
  const toggleMemeSound = () => { trackMemeBox("sound"); setMemeMuted(!memeMuted); }; // 13.046: counted
  // =====================================================
  // STATE VARIABLES
  // =====================================================

  const [allPosts, setAllPosts] = useState([]);
  // Final lag batch (2026-12-12): until the first batch arrives, a loading skeleton shows instead of "No posts available".
  const [feedLoaded, setFeedLoaded] = useState(false);
  const [currentPostIndex, setCurrentPostIndex] = useState(0);
  // 22.052 (Salem): a post opened from a shared link stays on screen (no automatic moving on) until the viewer moves on themselves.
  const [pinnedPostId, setPinnedPostId] = useState(null);
  // 13.059 (Salem B.2.5): a post with 5+ more 👎 than 👍 is hidden until the viewer clicks "Show anyway" (10 = automatic report, 30 = removed).
  const [shownAnyway, setShownAnyway] = useState([]);
  const memeHidden = post => !!post && ((post.downvotes || 0) - (post.upvotes || 0)) >= 5 && !shownAnyway.includes(post.id);
  const [currentPage, setCurrentPage] = useState(1);
  const [uploadedImages, setUploadedImages] = useState([]);
  const uploadPreviewsRef = useRef([]);
  const [isUploading, setIsUploading] = useState(false);
  const [commentImageData, setCommentImageData] = useState(null);
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [isCommentDialogOpen, setIsCommentDialogOpen] = useState(false);
  const [isViewCommentsDialogOpen, setIsViewCommentsDialogOpen] = useState(false);
  const [isFavoritesGridOpen, setIsFavoritesGridOpen] = useState(false);
  const [isFavoriteDetailOpen, setIsFavoriteDetailOpen] = useState(false);
  const [isZoomModalOpen, setIsZoomModalOpen] = useState(false);
  const [selectedFavoritePost, setSelectedFavoritePost] = useState(null);
  const [detailImageIndex, setDetailImageIndex] = useState(0);
  const [zoomImageIndex, setZoomImageIndex] = useState(0);
  const [commentTitle, setCommentTitle] = useState("");
  const [commentDescription, setCommentDescription] = useState("");
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadDescription, setUploadDescription] = useState("");
  const [currentUsername, setCurrentUsername] = useState("DemoUser");
  const [isMemeBoxHovered, setIsMemeBoxHovered] = useState(false);
  const autoplayFreshPosts = useRef(new Set());
  const filteredPostsRef = useRef([]);
  const allPostsRef = useRef([]);
  const currentPostIndexRef = useRef(0);
  const favoriteClickTimer = useRef(null);

  const [isCommentImageZoomOpen, setIsCommentImageZoomOpen] = useState(false);
  const [zoomedCommentImage, setZoomedCommentImage] = useState(null);

  const [isUserProfileModalOpen, setIsUserProfileModalOpen] = useState(false);
  const [selectedUsername, setSelectedUsername] = useState(null);

 // For user profile modal integration
  const [isViewingUserProfile, setIsViewingUserProfile] = useState(false);
  const [viewingUserData, setViewingUserData] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const SWIPE_THRESHOLD = 50;
  // README 13.045 (Salem): user id 3 has no limit on pictures/videos per meme; everyone else 10 (the server checks too).
  const MAX_UPLOAD_IMAGES = sharedUser?.id === 3 ? Infinity : 10;
  const ROTATION_IMAGE_DELAY_MS = 6000;
  const ROTATION_MOTION_DELAY_MS = 16000; // Videos/GIFs autoplay on their own, so give them more time before rotating.
  const toastTimerRef = useRef(null);
  const [toastMessage, setToastMessage] = useState("");
  useEffect(() => () => {
    uploadPreviewsRef.current.forEach(entry => URL.revokeObjectURL(entry.url));
  }, []);

  const showToast = useCallback((message) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToastMessage(message);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage("");
      toastTimerRef.current = null;
    }, 5000);
  }, []);


  // =====================================================
// EMOJI CONSTANTS WITH FALLBACKS
// =====================================================

// Initial emojis (try to use these first)
const EMOJIS = { 
  UPVOTE_INITIAL: <img src="/EmojisForUminionWebsite/GreenEmoji002ThumbsUp.webp" width="24" />,     // Fallback: 👍
  DOWNVOTE_INITIAL: <img src="/EmojisForUminionWebsite/GreenEmoji003ThumbsDown.webp" width="24" />,   // Fallback: 👎
  COMMENT_INITIAL: <img src="/EmojisForUminionWebsite/GreenEmoji004CommentOrChat.webp" width="24" />,     // Fallback: 💬

  // Fallback emojis (will appear if initial doesn't render) ((((Note from Salem: Fallback function presently not working (i believe, at least, not by actually falling back. anywho; keep that in mind -1:01pm on 3/5/26)
  UPVOTE_FALLBACK: "👍",
  DOWNVOTE_FALLBACK: "👎",
  COMMENT_FALLBACK: "💬",
};

  

  // =====================================================
  // AUTH STATUS CHECK
  // =====================================================

  useEffect(() => {
    setCurrentUsername(sharedUser?.username || "DemoUser");
    setCurrentUser(sharedUser);
    if (sharedUser) {
      // TURN ON WHEN YOU NEED TO DEBUG: identify the authenticated user inside each MemeBox instance.
      // console.log("[MEMEBOX] ✅ Logged in as:", sharedUser.username);
    }
  }, [sharedUser]);

  useEffect(() => {
    if (!showExternalUploadButton) return;
    const handleExternalUpload = () => openUploadDialog();
    document.addEventListener("uhub-memebox-upload", handleExternalUpload);
    return () => document.removeEventListener("uhub-memebox-upload", handleExternalUpload);
  }, [showExternalUploadButton]);

  // =====================================================
  // SAMPLE DATA
  // =====================================================

  const samplePosts = [
    {
      id: 1,
      title: "Laughing Cat",
      description: "This cat is having the best time ever!",
      images: [
        "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%23ff9999' width='400' height='300'/%3E%3Ctext x='50%25' y='50%25' font-size='48' fill='white' text-anchor='middle' dominant-baseline='middle'%3ECat Meme 1%3C/text%3E%3C/svg%3E",
      ],
      upvotes: 15,
      downvotes: 2,
      userVote: null,
      timestamp: new Date(Date.now() - 86400000),
      comments: [],
      isFavorited: false,
    },
    {
      id: 2,
      title: "Dog Jump",
      description: "Pupper jumping super high!",
      images: [
        "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%2399ccff' width='400' height='300'/%3E%3Ctext x='50%25' y='50%25' font-size='48' fill='white' text-anchor='middle' dominant-baseline='middle'%3EDog Meme 2%3C/text%3E%3C/svg%3E",
      ],
      upvotes: 8,
      downvotes: 1,
      userVote: null,
      timestamp: new Date(Date.now() - 172800000),
      comments: [],
      isFavorited: false,
    },
    {
      id: 3,
      title: "Sunset Meme",
      description: "A user-submitted sample post for the second Meme Box.",
      images: [
        "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%23f6b73c' width='400' height='300'/%3E%3Ctext x='50%25' y='50%25' font-size='42' fill='white' text-anchor='middle' dominant-baseline='middle'%3EUser Meme 3%3C/text%3E%3C/svg%3E",
      ],
      upvotes: 5,
      downvotes: 0,
      userVote: null,
      timestamp: new Date(Date.now() - 3600000),
      comments: [],
      isFavorited: false,
    },
    {
      id: 4,
      title: "Cosmic Meme",
      description: "Another user-submitted sample post for autoplay testing.",
      images: [
        "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%237b61ff' width='400' height='300'/%3E%3Ctext x='50%25' y='50%25' font-size='42' fill='white' text-anchor='middle' dominant-baseline='middle'%3EUser Meme 4%3C/text%3E%3C/svg%3E",
      ],
      upvotes: 3,
      downvotes: 1,
      userVote: null,
      timestamp: new Date(Date.now() - 1800000),
      comments: [],
      isFavorited: false,
    },
    {
      id: 5,
      title: "Green Room Meme",
      description: "A sample user-submitted post with a different score.",
      images: ["data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%2352b788' width='400' height='300'/%3E%3Ctext x='50%25' y='50%25' font-size='42' fill='white' text-anchor='middle' dominant-baseline='middle'%3EUser Meme 5%3C/text%3E%3C/svg%3E"],
      upvotes: 21, downvotes: 3, userVote: null, timestamp: new Date(Date.now() - 900000), comments: [], isFavorited: false,
    },
    {
      id: 6,
      title: "Orange Room Meme",
      description: "A sample post for testing randomized rotation.",
      images: ["data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%23f9844a' width='400' height='300'/%3E%3Ctext x='50%25' y='50%25' font-size='42' fill='white' text-anchor='middle' dominant-baseline='middle'%3EUser Meme 6%3C/text%3E%3C/svg%3E"],
      upvotes: 12, downvotes: 4, userVote: null, timestamp: new Date(Date.now() - 1200000), comments: [], isFavorited: false,
    },
    {
      id: 7,
      title: "Blue Room Meme",
      description: "Another sample user-submitted post.",
      images: ["data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%234ea8de' width='400' height='300'/%3E%3Ctext x='50%25' y='50%25' font-size='42' fill='white' text-anchor='middle' dominant-baseline='middle'%3EUser Meme 7%3C/text%3E%3C/svg%3E"],
      upvotes: 7, downvotes: 2, userVote: null, timestamp: new Date(Date.now() - 1500000), comments: [], isFavorited: false,
    },
    {
      id: 8,
      title: "Purple Room Meme",
      description: "A sample post with another vote count.",
      images: ["data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%239b5de5' width='400' height='300'/%3E%3Ctext x='50%25' y='50%25' font-size='42' fill='white' text-anchor='middle' dominant-baseline='middle'%3EUser Meme 8%3C/text%3E%3C/svg%3E"],
      upvotes: 30, downvotes: 5, userVote: null, timestamp: new Date(Date.now() - 1800000), comments: [], isFavorited: false,
    },
    {
      id: 9,
      title: "Pink Room Meme",
      description: "A sample post for the six-box test.",
      images: ["data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%23f15bb5' width='400' height='300'/%3E%3Ctext x='50%25' y='50%25' font-size='42' fill='white' text-anchor='middle' dominant-baseline='middle'%3EUser Meme 9%3C/text%3E%3C/svg%3E"],
      upvotes: 2, downvotes: 0, userVote: null, timestamp: new Date(Date.now() - 2100000), comments: [], isFavorited: false,
    },
    {
      id: 10,
      title: "Teal Room Meme",
      description: "A sample post with a high score.",
      images: ["data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%2300b4d8' width='400' height='300'/%3E%3Ctext x='50%25' y='50%25' font-size='42' fill='white' text-anchor='middle' dominant-baseline='middle'%3EUser Meme 10%3C/text%3E%3C/svg%3E"],
      upvotes: 44, downvotes: 6, userVote: null, timestamp: new Date(Date.now() - 2400000), comments: [], isFavorited: false,
    },
    {
      id: 11,
      title: "Red Room Meme",
      description: "A sample post with a low score.",
      images: ["data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%23e63946' width='400' height='300'/%3E%3Ctext x='50%25' y='50%25' font-size='42' fill='white' text-anchor='middle' dominant-baseline='middle'%3EUser Meme 11%3C/text%3E%3C/svg%3E"],
      upvotes: 9, downvotes: 1, userVote: null, timestamp: new Date(Date.now() - 2700000), comments: [], isFavorited: false,
    },
    {
      id: 12,
      title: "Gold Room Meme",
      description: "A final sample post for autoplay testing.",
      images: ["data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%23e9c46a' width='400' height='300'/%3E%3Ctext x='50%25' y='50%25' font-size='42' fill='white' text-anchor='middle' dominant-baseline='middle'%3EUser Meme 12%3C/text%3E%3C/svg%3E"],
      upvotes: 18, downvotes: 2, userVote: null, timestamp: new Date(Date.now() - 3000000), comments: [], isFavorited: false,
    },
  ];

  const userSubmittedSamplePosts = samplePosts.filter((post) => post.id >= 3);

  // =====================================================
  // INITIALIZATION - FETCH POSTS FROM DATABASE
  // =====================================================

  // =====================================================
  // FEED (Quest 2, 2026-12-12): small batches, comments on demand
  // =====================================================
  // Each MemeBox asks for 10 viral + 10 user posts (only the user feed when postSource is "user-submitted").
  // Pictures arrive as small WebP addresses (post.images) plus the originals (post.originalImages) for the zoom view.
  // Comments are loaded only when the comments panel opens (post.commentCount shows the number until then).
  // When every post has been shown, loadMorePosts() fetches another batch the MemeBox doesn't have yet.
  const formatFeedPost = (post) => ({
    id: post.id,
    title: post.title,
    description: post.description,
    images: post.images && post.images.length ? post.images : [samplePosts[0].images[0]],
    originalImages: post.original_images || post.images || [],
    upvotes: post.upvotes || 0,
    downvotes: post.downvotes || 0,
    userVote: null,
    timestamp: new Date(post.created_at),
    comments: [],
    commentCount: post.comment_count || 0,
    commentsLoaded: false,
    isFavorited: post.isFavorited || false,
    real: true, // 22.052: a post from the server (the sample posts shown when there are none can't be shared)
  });

  const fetchFeedBatch = useCallback(async (excludeIds = []) => {
    const exclude = excludeIds.length ? `&exclude=${excludeIds.join(",")}` : "";
    const feeds = postSource === "user-submitted" ? ["user-submitted"] : ["viral", "user-submitted"];
    const responses = await Promise.all(feeds.map((feed) =>
      fetch(`/api/memes/posts/${feed}?limit=10${exclude}`, { credentials: "include" })
        .then((response) => (response.ok ? response.json() : []))
        .catch(() => [])));
    const seen = new Set(excludeIds);
    const posts = [];
    for (const post of responses.flat()) {
      if (seen.has(post.id)) continue;
      seen.add(post.id);
      posts.push(formatFeedPost(post));
    }
    return posts;
  }, [postSource]);

  const loadingMorePostsRef = useRef(false);
  const loadMorePosts = useCallback(async () => {
    if (loadingMorePostsRef.current) return 0;
    loadingMorePostsRef.current = true;
    try {
      const currentIds = filteredPostsRef.current.concat(allPostsRef.current).map((post) => post.id).filter((id) => Number.isInteger(id));
      const more = await fetchFeedBatch([...new Set(currentIds)]);
      if (more.length) setAllPosts((previous) => previous.concat(more.filter((post) => !previous.some((existing) => existing.id === post.id))));
      return more.length;
    } finally {
      loadingMorePostsRef.current = false;
    }
  }, [fetchFeedBatch]);

  useEffect(() => {
    let active = true;
    // 22.052 (Salem): only the first MemeBox (the one with the Upload button) opens a shared post (?uhubmeme=<id>), first in its list.
    const sharedId = showExternalUploadButton ? peekSharedPost("meme") : null;
    const sharedPost = sharedId
      ? fetch(`/api/memes/posts/shared/${sharedId}`, { credentials: "include" })
        .then((response) => (response.ok ? response.json() : { missing: true }))
        .catch(() => ({ failed: true }))
      : Promise.resolve(null);
    Promise.all([fetchFeedBatch(), sharedPost]).then(([posts, shared]) => {
      if (!active) return;
      if (sharedId) {
        clearSharedPost("meme", 10000); // 22.053: a second copy of this MemeBox built in the next 10 s still opens it
        if (shared?.post) {
          const first = formatFeedPost(shared.post);
          posts = [first, ...posts.filter((post) => post.id !== first.id)];
          randomStartPending.current = false;
          autoplayFreshPosts.current.add(first.id);
          currentPostIndexRef.current = 0;
          setCurrentPostIndex(0);
          setPinnedPostId(first.id);
          setZoomImageIndex(0);
          setIsZoomModalOpen(true); // 22.054 (Salem): a shared post opens in its close-up (X top right, Prev · Random · Next, Share)
        } else showToast(shared?.missing ? "That MemeBox post was removed." : "That MemeBox post could not be opened just now.");
      }
      if (posts.length > 0) setAllPosts(posts);
      else setAllPosts(postSource === "all" ? samplePosts : userSubmittedSamplePosts);
      setFeedLoaded(true);
    }).catch(() => {
      if (active) { setAllPosts(postSource === "all" ? samplePosts : userSubmittedSamplePosts); setFeedLoaded(true); }
    });
    return () => { active = false; };
  }, [fetchFeedBatch]);


  

  // =====================================================
  // POST NAVIGATION
  // =====================================================

  // 13.046: "via" names how the member moved (button or swipe) for the Traffic window; the automatic rotation is not counted.
  const showNextPost = useCallback((via) => {
    trackMemeBox(typeof via === "string" ? via : "next");
    setPinnedPostId(null); // 22.052: moving on by hand ends a shared post's stay
    if (currentPostIndexRef.current >= allPosts.length - 1) {
      // Quest 2: at the last post, fetch a batch of different posts; wrap to the start if there are none.
      loadMorePosts().then((added) => {
        setCurrentPostIndex((prev) => (added > 0 ? prev + 1 : 0));
      });
      return;
    }
    setCurrentPostIndex((prev) => (prev + 1) % allPosts.length);
  }, [allPosts.length, loadMorePosts]);

  const showPreviousPost = useCallback((via) => {
    trackMemeBox(typeof via === "string" ? via : "previous");
    setPinnedPostId(null); // 22.052
    setCurrentPostIndex((prev) => (prev === 0 ? allPosts.length - 1 : prev - 1));
  }, [allPosts.length]);




const fetchCommentsForPost = useCallback(async (postId) => {
  try {
    const response = await fetch(`/api/memes/posts/${postId}/comments`, {
      credentials: "include",
    });

    if (!response.ok) return [];

    const comments = await response.json();
return comments.map((comment) => ({
  id: comment.id,
  username: comment.username || "Anonymous", // ✅ NEW: Add username
  title: comment.title,
  description: comment.description,
  image: comment.image_url,
  imageOriginal: comment.original_image_url || comment.image_url, // Quest 8: click opens the original
  upvotes: comment.upvotes || 0,
  downvotes: comment.downvotes || 0,
  userVote: comment.userVote || null, // ✅ NEW: Get from server instead of null
  timestamp: new Date(comment.created_at),
  hidden: false,
  is_deleted: comment.is_deleted || 0, // ✅ ADD THIS
}));
  } catch (error) {
    console.error(
      "[MEMEBOX] Error fetching comments for post",
      postId,
      ":",
      error,
    );
    return [];
  }
}, []);
  




  

  // =====================================================
  // VOTING FUNCTIONS
  // =====================================================

  const handleUpvote = useCallback(async () => {
  trackMemeBox("upvote");
  const post = allPosts[currentPostIndex];
  if (!post) return;

  try {
    console.log("[MEMEBOX] Upvoting post", post.id);

    const response = await fetch(`/api/memes/posts/${post.id}/upvote`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Upvote failed");
    }

    const data = await response.json();

    const updatedPosts = [...allPosts];
    updatedPosts[currentPostIndex].upvotes = data.upvotes;
    updatedPosts[currentPostIndex].downvotes = data.downvotes;
    updatedPosts[currentPostIndex].userVote = data.userVote;
    setAllPosts(updatedPosts);

    console.log("[MEMEBOX] ✅ Upvote successful");
  } catch (error) {
    console.error("[MEMEBOX] ❌ Upvote error:", error);
    showToast("Please Log in to be able to Upvote: " + error.message);
  }
}, [allPosts, currentPostIndex]);

const handleDownvote = useCallback(async () => {
  trackMemeBox("downvote");
  const post = allPosts[currentPostIndex];
  if (!post) return;

  try {
    console.log("[MEMEBOX] Downvoting post", post.id);

    const response = await fetch(`/api/memes/posts/${post.id}/downvote`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Downvote failed");
    }

    const data = await response.json();

    const updatedPosts = [...allPosts];
    updatedPosts[currentPostIndex].upvotes = data.upvotes;
    updatedPosts[currentPostIndex].downvotes = data.downvotes;
    updatedPosts[currentPostIndex].userVote = data.userVote;
    setAllPosts(updatedPosts);

    console.log("[MEMEBOX] ✅ Downvote successful");
  } catch (error) {
    console.error("[MEMEBOX] ❌ Downvote error:", error);
    showToast("Please Log in to be able to Downvote: " + error.message);
  }
}, [allPosts, currentPostIndex]);



// =====================================================
// COMMENT VOTING FUNCTIONS
// =====================================================

const handleCommentVote = useCallback((commentIndex, voteType) => {
  const updatedPosts = [...allPosts];
  const post = updatedPosts[currentPostIndex];
  const comment = post.comments[commentIndex];

  if (!comment) return;

  if (voteType === 1) {
    // Upvote
    if (comment.userVote === 1) {
      comment.upvotes--;
      comment.userVote = null;
    } else if (comment.userVote === -1) {
      comment.downvotes--;
      comment.upvotes++;
      comment.userVote = 1;
    } else {
      comment.upvotes++;
      comment.userVote = 1;
    }
  } else if (voteType === -1) {
    // Downvote
    if (comment.userVote === -1) {
      comment.downvotes--;
      comment.userVote = null;
    } else if (comment.userVote === 1) {
      comment.upvotes--;
      comment.downvotes++;
      comment.userVote = -1;
    } else {
      comment.downvotes++;
      comment.userVote = -1;
    }
  }

  setAllPosts(updatedPosts);
}, [allPosts, currentPostIndex]);





  const handleCommentVoteWithAPI = useCallback(
  async (commentId, commentIndex, voteType) => {
    const post = allPosts[currentPostIndex];
    if (!post) return;

    try {
      // Update backend first
      const endpoint = voteType === 1 
        ? `/api/memes/comments/${commentId}/upvote`
        : `/api/memes/comments/${commentId}/downvote`;

      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });

      if (!response.ok) {
        throw new Error("Vote failed");
      }

      // Then update frontend state
      const updatedPosts = [...allPosts];
      const comment = updatedPosts[currentPostIndex].comments[commentIndex];
      if (!comment) return;

      if (voteType === 1) {
        if (comment.userVote === 1) {
          comment.upvotes--;
          comment.userVote = null;
        } else if (comment.userVote === -1) {
          comment.downvotes--;
          comment.upvotes++;
          comment.userVote = 1;
        } else {
          comment.upvotes++;
          comment.userVote = 1;
        }
      } else if (voteType === -1) {
        if (comment.userVote === -1) {
          comment.downvotes--;
          comment.userVote = null;
        } else if (comment.userVote === 1) {
          comment.upvotes--;
          comment.downvotes++;
          comment.userVote = -1;
        } else {
          comment.downvotes++;
          comment.userVote = -1;
        }
      }

      setAllPosts(updatedPosts);
      console.log("[MEMEBOX] ✅ Comment vote synced with database");
    } catch (error) {
      console.error("[MEMEBOX] ❌ Comment vote error:", error);
      showToast("Failed to vote on comment: " + error.message);
    }
  },
  [allPosts, currentPostIndex]
);


  

  

  // =====================================================
  // FAVORITE FUNCTIONS
  // =====================================================

const handleFavorite = useCallback(async () => {
  trackMemeBox("favorite");
  const post = allPosts[currentPostIndex];
  if (!post) return;

  try {
    console.log("[MEMEBOX] Toggling favorite for post", post.id);

    const response = await fetch(`/api/memes/posts/${post.id}/favorite`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Failed to toggle favorite");
    }

    const data = await response.json();

    const updatedPosts = [...allPosts];
    updatedPosts[currentPostIndex].isFavorited = data.isFavorited;
    setAllPosts(updatedPosts);

    console.log("[MEMEBOX] ✅ Favorite toggled:", data.isFavorited);
  } catch (error) {
    console.error("[MEMEBOX] ❌ Favorite error:", error);
    showToast("Please Log In To be able to Favorite: " + error.message);
  }
}, [allPosts, currentPostIndex]);

const handleFavoriteButtonClick = useCallback(() => {
  if (favoriteClickTimer.current) {
    window.clearTimeout(favoriteClickTimer.current);
  }

  favoriteClickTimer.current = window.setTimeout(() => {
    handleFavorite();
    favoriteClickTimer.current = null;
  }, 250);
}, [handleFavorite]);

const handleFavoriteButtonDoubleClick = useCallback(() => {
  if (favoriteClickTimer.current) {
    window.clearTimeout(favoriteClickTimer.current);
    favoriteClickTimer.current = null;
  }
  showFavoritesGrid();
}, []);



  
const handleDeletePost = useCallback(async () => {
  trackMemeBox("delete post");
  const post = allPosts[currentPostIndex];
  if (!post) return;

  const confirmed = window.confirm(
    `Are you sure you want to delete "${post.title}"? This will also delete all comments on this post.`
  );
  if (!confirmed) return;

  try {
    console.log("[MEMEBOX] Deleting post", post.id);

    const response = await fetch(`/api/memes/posts/${post.id}`, {
      method: "DELETE",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Failed to delete post");
    }

    // Remove post from allPosts
    const updatedPosts = allPosts.filter((p) => p.id !== post.id);
    setAllPosts(updatedPosts);
    
    // Navigate to next post or previous
    if (updatedPosts.length > 0) {
      setCurrentPostIndex(Math.max(0, currentPostIndex - 1));
    }

    console.log("[MEMEBOX] ✅ Post deleted successfully");
  } catch (error) {
    console.error("[MEMEBOX] ❌ Delete error:", error);
    showToast("Failed to delete post: " + error.message);
  }
}, [allPosts, currentPostIndex]);

  


  const handleDeleteComment = useCallback(
  async (commentId, commentIndex) => {
    const post = allPosts[currentPostIndex];
    if (!post) return;

    const confirmed = window.confirm(
      "Are you sure you want to delete this comment? The text will be replaced with 'author deleted comment'."
    );
    if (!confirmed) return;

    try {
      console.log("[MEMEBOX] Deleting comment", commentId);

      const response = await fetch(`/api/memes/comments/${commentId}/delete`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to delete comment");
      }

      // Update comment in state to mark as deleted
      const updatedPosts = [...allPosts];
      updatedPosts[currentPostIndex].comments[commentIndex].is_deleted = 1;
      updatedPosts[currentPostIndex].comments[commentIndex].description = null;
      setAllPosts(updatedPosts);

      console.log("[MEMEBOX] ✅ Comment deleted successfully");
    } catch (error) {
      console.error("[MEMEBOX] ❌ Delete comment error:", error);
      showToast("Failed to delete comment: " + error.message);
    }
  },
  [allPosts, currentPostIndex]
);

  const removeFromFavorites = useCallback(
    (postId) => {
      const updatedPosts = allPosts.map((post) =>
        post.id === postId ? { ...post, isFavorited: false } : post
      );
      setAllPosts(updatedPosts);
      closeFavoriteDetail();
    },
    [allPosts]
  );





  
  // =====================================================
  // DIALOG FUNCTIONS
  // =====================================================

  const openUploadDialog = () => { trackMemeBox("upload"); setIsUploadDialogOpen(true); };
  const closeUploadDialog = () => {
    if (isUploading) return;
    setIsUploadDialogOpen(false);
    setUploadTitle("");
    setUploadDescription("");
    setUploadedImages([]);
    uploadPreviewsRef.current.forEach(entry => URL.revokeObjectURL(entry.url));
    uploadPreviewsRef.current = [];
  };

  const openCommentDialog = () => setIsCommentDialogOpen(true);
  const closeCommentDialog = () => {
    setIsCommentDialogOpen(false);
    setCommentTitle("");
    setCommentDescription("");
    setCommentImageData(null);
  };

  // Quest 2: comments load only when the comments panel opens.
  const ensureCommentsLoaded = async (post) => {
    if (!post || post.commentsLoaded || !Number.isInteger(post.id)) return;
    const comments = await fetchCommentsForPost(post.id);
    setAllPosts((previous) => previous.map((entry) => (entry.id === post.id
      ? { ...entry, comments, commentsLoaded: true, commentCount: comments.length }
      : entry)));
  };
  const openViewCommentsDialog = () => {
    trackMemeBox("comments");
    setIsViewCommentsDialogOpen(true);
    void ensureCommentsLoaded(displayPost);
  };
  const commentCountOf = (post) => (post ? (post.commentsLoaded ? post.comments.length : (post.commentCount ?? post.comments.length)) : 0);
  const closeViewCommentsDialog = () => setIsViewCommentsDialogOpen(false);

  const showFavoritesGrid = () => { trackMemeBox("favorites list"); setIsFavoritesGridOpen(true); };
  const closeFavoritesGrid = () => setIsFavoritesGridOpen(false);

  const openFavoriteDetail = (post) => {
    setSelectedFavoritePost(post);
    setIsFavoriteDetailOpen(true);
  };

  const closeFavoriteDetail = () => {
    setIsFavoriteDetailOpen(false);
    setSelectedFavoritePost(null);
  };

  // =====================================================
  // ZOOM MODAL FUNCTIONS
  // =====================================================

  const openZoomModal = (imageIndex = 0) => {
    trackMemeBox("open picture");
    setZoomImageIndex(imageIndex);
    setIsZoomModalOpen(true);
  };

  const closeZoomModal = () => {
    setIsZoomModalOpen(false);
  };

  const zoomNextPost = () => {
    showNextPost();
    setZoomImageIndex(0);
  };

  const zoomPreviousPost = () => {
    showPreviousPost();
    setZoomImageIndex(0);
  };

  // 22.054 (Salem): "between next post and prev post should be a random button": jumps to any other post at random (loads more first
  // when the MemeBox holds only one).
  const zoomRandomPost = async () => {
    trackMemeBox("random");
    setPinnedPostId(null);
    setZoomImageIndex(0);
    if (filteredPostsRef.current.length < 2) await loadMorePosts();
    const posts = filteredPostsRef.current.length >= 2 ? filteredPostsRef.current : allPostsRef.current;
    if (posts.length < 2) return;
    let next = currentPostIndexRef.current;
    while (next === currentPostIndexRef.current) next = Math.floor(Math.random() * posts.length);
    autoplayFreshPosts.current.add(posts[next].id);
    currentPostIndexRef.current = next;
    setCurrentPostIndex(next);
  };
  // 22.054 (Salem): the Share emoji (no word) used in the close-up and the favourites close-up.
  const sharePostById = async (post) => {
    if (!post?.real || !Number.isInteger(post.id)) return;
    trackMemeBox("share");
    const text = shareResultText(await sharePost("meme", post.id, post.title));
    if (text) showToast(text);
  };

  const zoomNextImage = () => {
    const post = allPosts[currentPostIndex];
    if (post && zoomImageIndex < post.images.length - 1) {
      setZoomImageIndex((prev) => prev + 1);
    }
  };

  const zoomPreviousImage = () => {
    if (zoomImageIndex > 0) {
      setZoomImageIndex((prev) => prev - 1);
    }
  };



const openCommentImageZoom = (imageUrl) => {
  setZoomedCommentImage(imageUrl);
  setIsCommentImageZoomOpen(true);
};

const openUserProfile = async (username) => {
  try {
    console.log("[MEMEBOX] Fetching profile for user:", username);
    // Fetch user by username - endpoint must return full user object with ID
    const response = await fetch(`/api/users/by-username/${username}`, {
      credentials: "include",
    });

    if (response.ok) {
      const userData = await response.json();
      console.log("[MEMEBOX] ✅ User profile fetched:", userData);
      setViewingUserData(userData);
      setIsViewingUserProfile(true);
    } else {
      console.error("[MEMEBOX] User not found:", username);
      showToast(`User "${username}" not found`);
    }
  } catch (error) {
    console.error("[MEMEBOX] Error fetching user profile:", error);
    showToast("Failed to load user profile");
  }
};

  const closeUserProfile = () => {
    setIsViewingUserProfile(false);
    setViewingUserData(null);
  };

const closeCommentImageZoom = () => {
  setIsCommentImageZoomOpen(false);
  setZoomedCommentImage(null);
};




  
  // =====================================================
  // FILE UPLOAD FUNCTIONS
  // =====================================================

  const handleFileSelect = (e) => {
  const files = Array.from(e.target.files || []);
  // ~~const MAX_FILE_SIZE = 50 * 1024 * 1024 * 1024; // 50GB~~ (out of date, 22.051)
  // 22.051 (Salem): members up to 2 GB per file; user id 3 (uSalem) any size. Pictures 15 MB for everyone (the server checks too).
  const MAX_FILE_SIZE = sharedUser?.id === 3 ? Infinity : 2 * 1024 * 1024 * 1024;
  const MAX_PICTURE_SIZE = 15 * 1024 * 1024;
  const selected = [...uploadPreviewsRef.current];
  if (files.length + selected.length > MAX_UPLOAD_IMAGES) {
    showToast(`A meme can have up to ${MAX_UPLOAD_IMAGES} media entries.`);
    e.target.value = "";
    return;
  }
  for (const file of files) {
    if (!/\.(mp4|mov|gif|jpe?g|png)$/i.test(file.name)) {
      showToast(`Unsupported file "${file.name}". Choose MP4, MOV, GIF, JPG, JPEG or PNG.`);
      e.target.value = "";
      return;
    }
    if (/\.(gif|jpe?g|png)$/i.test(file.name) && file.size > MAX_PICTURE_SIZE) {
      showToast(`Picture "${file.name}" is too big. Pictures can be up to 15 MB.`);
      e.target.value = "";
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      showToast(`File "${file.name}" is too big. Each file can be up to 2 GB.`); // ~~Max size: 50GB~~ (22.051)
      e.target.value = "";
      return;
    }
  }
  files.forEach(file => selected.push({ file, url: URL.createObjectURL(file) }));
  uploadPreviewsRef.current = selected;
  setUploadedImages(selected);
  e.target.value = "";
};

  const handleCommentImageSelect = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setCommentImageData(event.target.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const removeUploadedImage = (index) => {
    if (isUploading) return;
    URL.revokeObjectURL(uploadPreviewsRef.current[index].url);
    uploadPreviewsRef.current = uploadPreviewsRef.current.filter((_, i) => i !== index);
    setUploadedImages(uploadPreviewsRef.current);
  };

  // =====================================================
  // FORM SUBMISSION
  // =====================================================

  const submitUpload = async () => {
    if (isUploading) return;
    if (!isUploadTitleOptional && !uploadTitle.trim()) {
      showToast("Please enter a title");
      return;
    }
    if (uploadedImages.length === 0) {
      showToast("Please select at least one image or video");
      return;
    }

    setIsUploading(true);
    try {
      console.log("[MEMEBOX] Uploading post with", uploadedImages.length, "images...");

      const formData = new FormData();
      formData.append("title", uploadTitle);
      formData.append("description", uploadDescription);
      uploadedImages.forEach(entry => formData.append("media", entry.file));
      const response = await fetch("/api/memes/posts", {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      if (!response.ok) {
        let errorMsg = "Upload failed";
        try {
          const error = await response.json();
          errorMsg = error.error || "Upload failed";
        } catch {
          errorMsg = `Upload failed (${response.status} ${response.statusText})`;
        }
        throw new Error(errorMsg);
      }

      const result = await response.json();
      console.log("[MEMEBOX] ✅ Post uploaded with ID:", result.id);
      // 13.046: user 3's uploads of more than 20 files are saved, then posted 20 at a time ("." posts, 5 minutes apart).
      const queuedBigUpload = Number(result.queued) > 0;
      if (queuedBigUpload) showToast(result.message || `Saved. They go up as ${result.queued} posts of up to 20, 5 minutes apart.`);

      const newPost = !result.id ? null : {
        id: result.id,
        title: queuedBigUpload ? "." : uploadTitle,
        description: queuedBigUpload ? "" : uploadDescription,
        images: result.images,
        upvotes: 0,
        downvotes: 0,
        userVote: null,
        timestamp: new Date(),
        comments: [],
        isFavorited: false,
        real: true, // 22.052: shareable at once
      };

      if (newPost) setAllPosts((prev) => [newPost, ...prev]);
      setIsUploadDialogOpen(false);
      setUploadTitle("");
      setUploadDescription("");
      setUploadedImages([]);
      uploadPreviewsRef.current.forEach(entry => URL.revokeObjectURL(entry.url));
      uploadPreviewsRef.current = [];
    } catch (error) {
      console.error("[MEMEBOX] ❌ Upload error:", error);
      showToast("Failed to upload: " + error.message);
    } finally {
      setIsUploading(false);
    }
  };



const submitComment = async () => {
  if (!commentTitle.trim() && !commentDescription.trim()) {
    showToast("Please enter a comment title and description");
    return;
  }

  const post = allPosts[currentPostIndex];
  if (!post) return;

  try {
    console.log("[MEMEBOX] Submitting comment for post", post.id);
    trackMemeBox("comment sent");

    const response = await fetch(`/api/memes/posts/${post.id}/comments`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: commentTitle.trim() || null,
        description: commentDescription.trim() || null,
        image: commentImageData || null,
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      console.error("[MEMEBOX] Server error:", error);
      throw new Error(error.error || "Failed to add comment");
    }

    const newComment = await response.json();
    console.log("[MEMEBOX] ✅ Comment created with ID:", newComment.id);

    // ✅ FIXED: Fetch fresh comments from database instead of just adding to state
    const freshComments = await fetchCommentsForPost(post.id);
    
    const updatedPosts = [...allPosts];
    updatedPosts[currentPostIndex].comments = freshComments;
    updatedPosts[currentPostIndex].commentsLoaded = true;
    setAllPosts(updatedPosts);
    closeCommentDialog();
  } catch (error) {
    console.error("[MEMEBOX] ❌ Comment error:", error);
    showToast("Failed to add comment: " + error.message);
  }
};



  
  // =====================================================
  // UTILITY FUNCTIONS
  // =====================================================

  const getTimeElapsed = (timestamp) => {
    const now = new Date();
    const seconds = Math.floor((now - timestamp) / 1000);

    if (seconds < 60) return "Just now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
    return `${Math.floor(seconds / 604800)}w ago`;
  };

  // Detects both base64 data URIs (data:video/mp4;base64,...) and plain URL extensions.
  const isVideoFile = (url) => {
    if (!url) return false;
    if (/^data:video\//i.test(url)) return true;
    return /\.(mp4|webm|ogg|mov|avi|mkv)(\?|$)/i.test(url);
  };

  const isGifFile = (url) => {
    if (!url) return false;
    if (/^data:image\/gif/i.test(url)) return true;
    return /\.gif(\?|$)/i.test(url);
  };

  // Videos and GIFs both autoplay/animate on their own, so they get the slower rotation delay.
  const isMotionMedia = (url) => isVideoFile(url) || isGifFile(url);

  const getPageTitle = () => {
    if (postSource === "user-submitted") return "All Posts";
    if (currentPage === 1) return "User Posts";
    if (currentPage === 2) return "All Posts";
    if (currentPage === 3) return "Favorites";
    return "Posts";
  };

  const handlePageNavigation = () => {
    trackMemeBox("user posts");
    setCurrentPage((prev) => (prev === 3 ? 1 : prev + 1));
    setCurrentPostIndex(0);
  };

  // =====================================================
  // TOUCH HANDLING
  // =====================================================

  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e) => {
    const touchEndX = e.changedTouches[0].clientX;
    const touchEndY = e.changedTouches[0].clientY;
    const diffX = touchStartX.current - touchEndX;
    const diffY = touchStartY.current - touchEndY;

    if (Math.abs(diffX) > SWIPE_THRESHOLD && Math.abs(diffY) < SWIPE_THRESHOLD / 2) {
      if (diffX > 0) {
        showNextPost("swipe next");
      } else {
        showPreviousPost("swipe previous");
      }
    }
  };

  // =====================================================
  // FILTERED POSTS & DISPLAY
  // =====================================================

  const getFilteredPosts = useCallback(() => {
    if (currentPage === 1) {
      // Page 1 tab: Represents the AllPostsFolder, containing viral and user-submitted posts together.
      return allPosts;
    } else if (currentPage === 2) {
      // Page 2 tab: Represents the UserSubPostsFolder by name for future work.
      // Current behavior remains the low-downvote filter; user-submitted posts are already merged into allPosts.
      return allPosts.filter((p) => p.downvotes < 5);
    } else if (currentPage === 3) {
      // Page 3 tab: Represents the current user's FavoritesPostsFolder.
      return allPosts.filter((p) => p.isFavorited);
    }
    return allPosts;
  }, [allPosts, currentPage]);

  const filteredPosts = getFilteredPosts();
  const displayPost = filteredPosts[currentPostIndex];
  // 13.046: a post counts as viewed after 2 seconds on screen in a visible tab (once per post per tab per day; counts only).
  const displayPostId = displayPost?.id;
  useEffect(() => {
    if (!displayPostId) return undefined;
    const timer = window.setTimeout(() => { if (document.visibilityState === "visible") trackMemeView(displayPostId); }, 2000);
    return () => window.clearTimeout(timer);
  }, [displayPostId]);
  const favoritesPosts = allPosts.filter((p) => p.isFavorited);

  useEffect(() => {
    filteredPostsRef.current = filteredPosts;
    allPostsRef.current = allPosts;
    currentPostIndexRef.current = currentPostIndex;
  }, [filteredPosts, allPosts, currentPostIndex]);

  useEffect(() => {
    autoplayFreshPosts.current.clear();
    setCurrentPostIndex(0);
  }, [currentPage]);

  const randomStartPending = useRef(randomStart);
  useEffect(() => {
    if (!randomStartPending.current || filteredPosts.length === 0) return;
    randomStartPending.current = false;
    let candidates = filteredPosts.filter((post) => !mainMemeBoxShownPostIds.has(post.id));
    if (candidates.length === 0) {
      mainMemeBoxShownPostIds.clear();
      candidates = filteredPosts;
    }
    const nextPost = candidates[Math.floor(Math.random() * candidates.length)];
    const nextIndex = filteredPosts.findIndex((post) => post.id === nextPost.id);
    autoplayFreshPosts.current.add(nextPost.id);
    currentPostIndexRef.current = nextIndex;
    setCurrentPostIndex(nextIndex);
  }, [filteredPosts.length]);

  useEffect(() => {
    if (showExternalUploadButton && !randomStartPending.current && displayPost?.id != null) mainMemeBoxShownPostIds.add(displayPost.id);
  }, [showExternalUploadButton, displayPost?.id]);

  useEffect(() => {
    if ((pinnedPostId != null && displayPost?.id === pinnedPostId) || isMemeBoxHovered || filteredPosts.length < 2 || isUploadDialogOpen || isCommentDialogOpen || isViewCommentsDialogOpen || isFavoritesGridOpen || isZoomModalOpen) {
      return;
    }

    let rotationTimeout = null;

    const scheduleNextRotation = () => {
      const posts = filteredPostsRef.current;
      const currentPost = posts[currentPostIndexRef.current];
      const delay = currentPost?.images?.some(isMotionMedia) ? ROTATION_MOTION_DELAY_MS : ROTATION_IMAGE_DELAY_MS;

      rotationTimeout = window.setTimeout(() => {
        const latestPosts = filteredPostsRef.current;
        const freshCutoff = Date.now() - (100 * 60 * 60 * 1000);
        const freshPosts = latestPosts.filter((post) => new Date(post.timestamp).getTime() >= freshCutoff);
        const latestCurrentPost = latestPosts[currentPostIndexRef.current];

        if (latestCurrentPost && freshPosts.some((post) => post.id === latestCurrentPost.id)) {
          autoplayFreshPosts.current.add(latestCurrentPost.id);
        }

        const unseenFreshPosts = freshPosts.filter((post) => !autoplayFreshPosts.current.has(post.id));
        const unseenPosts = latestPosts.filter((post) => !autoplayFreshPosts.current.has(post.id));
        const candidates = unseenFreshPosts.length > 0 ? unseenFreshPosts : unseenPosts;
        const nextPost = candidates[Math.floor(Math.random() * candidates.length)];

        if (nextPost) {
          const nextIndex = latestPosts.findIndex((post) => post.id === nextPost.id);
          autoplayFreshPosts.current.add(nextPost.id);
          currentPostIndexRef.current = nextIndex;
          setCurrentPostIndex(nextIndex);
        } else {
          autoplayFreshPosts.current.clear();
          void loadMorePosts(); // Quest 2: every post was shown; bring in different ones for the next rounds.
          const nextIndex = Math.floor(Math.random() * latestPosts.length);
          currentPostIndexRef.current = nextIndex;
          setCurrentPostIndex(nextIndex);
        }

        scheduleNextRotation();
      }, delay);
    };

    scheduleNextRotation();

    return () => window.clearTimeout(rotationTimeout);
  }, [pinnedPostId, displayPost?.id, filteredPosts.length, currentPostIndex, isMemeBoxHovered, isUploadDialogOpen, isCommentDialogOpen, isViewCommentsDialogOpen, isFavoritesGridOpen, isZoomModalOpen]);

  // =====================================================
  // STYLES
  // =====================================================

  const styles = {
    container: {
      display: "flex",
      flexDirection: "column",
      minHeight: embedded ? "auto" : "100vh",
      backgroundColor: "#1a1a1a",
      color: "#ffffff",
      fontFamily: "inherit",
      overflow: "auto",
    },
    navbar: {
      backgroundColor: "rgba(0, 0, 0, 0.6)",
      borderBottom: "2px solid #444444",
      padding: "16px 0",
      boxShadow: "0 4px 6px rgba(0, 0, 0, 0.3)",
    },
    navbarContent: {
  maxWidth: "1400px",
  margin: "0 auto",
  padding: "0 5px", 
  display: "flex",
  flexWrap: "wrap",          // ⭐ allows second line to drop
  justifyContent: "center",  // ⭐ centers both rows
  gap: "5px",               // optional, looks nicer
},

    navbarTitle: {
      fontSize: "28px",
      fontWeight: "bold",
      margin: 0,
      color: "#00ff00",
    },
    navbarButtons: {
  display: "flex",
  gap: "5px",
  width: "100%",            // ⭐ forces new line
  justifyContent: "center", // ⭐ centers the buttons
},

    navButton: {
      backgroundColor: "#222222",
      color: "#ffffff",
      border: "none",
      padding: "8px 16px",
      borderRadius: "6px",
      cursor: "pointer",
      fontSize: "14px",
      fontWeight: "500",
      transition: "all 0.3s ease",
    },
    postViewerContainer: {
      flex: 1,
      display: "flex",
      flexDirection: "column",
      overflow: "auto",
      padding: "20px",
    },
    // ✅ NEW: Stack images vertically
    imagesStack: {
      display: "flex",
      flexDirection: "column",
      gap: "16px",
      margin: "0 auto 20px",
      maxWidth: "600px",
      width: "100%",
    },
    mediaItem: {
      position: "relative",
      borderRadius: "12px",
      overflow: "hidden",
      boxShadow: "0 8px 16px rgba(0, 0, 0, 0.5)",
      cursor: "pointer",
      backgroundColor: "#333333",
    },
    postImage: {
      width: "100%",
      height: "auto",
      display: "block",
      borderRadius: "12px",
    },
    postVideo: {
      width: "100%",
      height: "auto",
      display: "block",
      borderRadius: "12px",
      backgroundColor: "#000000",
    },
    playIcon: {
      borderRadius: "50%",
      display: "flex",
      justifyContent: "center",
      cursor: "pointer",
      fontSize: "18px",
      transition: "all 0.3s ease",
    },
    postInfo: {
      textAlign: "center",
      marginBottom: "20px",
    },
    postTitle: {
      fontSize: "24px",
      fontWeight: "bold",
      margin: "0 0 8px 0",
      color: "#00ff00",
    },
    postDescription: {
      fontSize: "14px",
      color: "#cccccc",
      margin: "0 0 8px 0",
    },
    postTime: {
      fontSize: "12px",
      color: "#999999",
      margin: 0,
    },
    voteSection: {
      display: "flex",
      justifyContent: "space-around",
      marginBottom: "20px",
      padding: "16px",
      backgroundColor: "#222222",
      borderRadius: "8px",
    },
    voteCount: {
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
    },
    voteNumber: {
      fontSize: "20px",
      fontWeight: "bold",
      color: "#00ff00",
    },
    voteLabel: {
      fontSize: "12px",
      color: "#999999",
      marginTop: "4px",
    },
    actionButtonsContainer: {
      display: "flex",
      flexWrap: "nowrap",
      gap: "5px",
      width: "100%",
      marginBottom: "16px",
      justifyContent: "center",
    },
    actionButton: {
      backgroundColor: "#222222",
      color: "#ffffff",
      border: "none",
      padding: "8px 10px",
      borderRadius: "6px",
      cursor: "pointer",
      fontSize: "13px",
      fontWeight: "500",
      transition: "all 0.3s ease",
      minWidth: 0,
      flex: 1,
    },
    actionButtonActive: {
      backgroundColor: "#00ff00",
      color: "#000000",
      borderColor: "#00ff00",
    },
    navigationButtons: {
      display: "flex",
      gap: "12px",
      marginBottom: "12px",
      justifyContent: "center",
    },
    navArrowButton: {
      backgroundColor: "#222222",
      color: "#ffffff",
      border: "none",
      padding: "10px 20px",
      borderRadius: "6px",
      cursor: "pointer",
      fontSize: "14px",
      fontWeight: "500",
      minWidth: "120px",
      display: "flex",
  flexDirection: "column",
  alignItems: "center",
    },
    overlay: {
      position: "fixed",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: "rgba(0, 0, 0, 0.9)",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 1000,
      padding: "20px",
    },
    zoomModalContent: {
      position: "relative",
      maxWidth: "90vw",
      maxHeight: "90vh",
      display: "flex",
      flexDirection: "column",
      backgroundColor: "#222222",
      borderRadius: "12px",
      padding: "20px",
    },
    zoomImage: {
      maxWidth: "100%",
      maxHeight: "70vh",
      objectFit: "contain",
      borderRadius: "8px",
      marginBottom: "16px",
    },
    zoomVideo: {
      maxWidth: "100%",
      maxHeight: "70vh",
      objectFit: "contain",
      borderRadius: "8px",
      marginBottom: "16px",
    },
    zoomControls: {
      display: "flex",
      gap: "8px",
      justifyContent: "center",
      flexWrap: "wrap",
    },
    zoomButton_control: {
      backgroundColor: "#555555",
      color: "#ffffff",
      border: "none",
      padding: "10px 20px",
      borderRadius: "6px",
      cursor: "pointer",
      fontSize: "13px",
      fontWeight: "500",
    },
    dialog: {
      backgroundColor: "#222222",
      borderRadius: "12px",
      boxShadow: "0 8px 32px rgba(0, 0, 0, 0.8)",
      maxWidth: "500px",
      width: "100%",
      maxHeight: "80vh",
      display: "flex",
      flexDirection: "column",
    },
    favoritesDialog: {
      backgroundColor: "#222222",
      borderRadius: "12px",
      boxShadow: "0 8px 32px rgba(0, 0, 0, 0.8)",
      maxWidth: "800px",
      width: "100%",
      maxHeight: "85vh",
      display: "flex",
      flexDirection: "column",
    },
    dialogHeader: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      padding: "20px",
      borderBottom: "1px solid #444444",
    },
    dialogContent: {
      flex: 1,
      overflow: "auto",
      padding: "20px",
    },
    dialogFooter: {
      display: "flex",
      gap: "12px",
      padding: "16px 20px",
      borderTop: "1px solid #444444",
      justifyContent: "flex-end",
    },
    closeButton: {
      backgroundColor: "transparent",
      color: "#ffffff",
      border: "none",
      fontSize: "24px",
      cursor: "pointer",
      padding: "0",
      width: "32px",
      height: "32px",
    },
    formGroup: {
      marginBottom: "16px",
    },
    label: {
      display: "block",
      marginBottom: "6px",
      fontSize: "14px",
      fontWeight: "500",
      color: "#ffffff",
    },
    input: {
      width: "100%",
      padding: "8px 12px",
      backgroundColor: "#333333",
      color: "#ffffff",
      border: "1px solid #444444",
      borderRadius: "6px",
      fontSize: "14px",
      boxSizing: "border-box",
    },
    textarea: {
      width: "100%",
      padding: "8px 12px",
      backgroundColor: "#333333",
      color: "#ffffff",
      border: "1px solid #444444",
      borderRadius: "6px",
      fontSize: "14px",
      boxSizing: "border-box",
      fontFamily: "inherit",
      minHeight: "100px",
      resize: "vertical",
    },
    characterCount: {
      display: "block",
      fontSize: "12px",
      color: "#999999",
      marginTop: "4px",
    },
    fileInput: {
      width: "100%",
      padding: "8px 12px",
      backgroundColor: "#333333",
      color: "#ffffff",
      border: "1px solid #444444",
      borderRadius: "6px",
      cursor: "pointer",
      boxSizing: "border-box",
    },
    helpText: {
      fontSize: "12px",
      color: "#999999",
      marginTop: "6px",
    },
    imagePreviewContainer: {
      marginTop: "16px",
      padding: "12px",
      backgroundColor: "#333333",
      borderRadius: "8px",
    },
    imagePreviewGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fill, minmax(80px, 1fr))",
      gap: "8px",
      marginTop: "8px",
    },
    imagePreviewItem: {
      position: "relative",
      borderRadius: "6px",
      overflow: "hidden",
    },
    imagePreview: {
      width: "100%",
      height: "80px",
      objectFit: "cover",
      borderRadius: "6px",
    },
    removeImageButton: {
      position: "absolute",
      top: "2px",
      right: "2px",
      backgroundColor: "rgba(255, 0, 0, 0.8)",
      color: "#ffffff",
      border: "none",
      width: "24px",
      height: "24px",
      borderRadius: "50%",
      cursor: "pointer",
      fontSize: "14px",
      fontWeight: "bold",
    },
    cancelButton: {
      backgroundColor: "#666666",
      color: "#ffffff",
      border: "none",
      padding: "10px 20px",
      borderRadius: "6px",
      cursor: "pointer",
      fontSize: "14px",
      fontWeight: "500",
      transition: "all 0.3s ease",
    },
    submitButton: {
      backgroundColor: "#00ff00",
      color: "#000000",
      border: "none",
      padding: "10px 20px",
      borderRadius: "6px",
      cursor: "pointer",
      fontSize: "14px",
      fontWeight: "bold",
      transition: "all 0.3s ease",
    },
    emptyState: {
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      height: "100%",
      fontSize: "18px",
      color: "#999999",
    },
    footer: {
      backgroundColor: "#222222",
      borderTop: "2px solid #444444",
      padding: "12px 20px",
      textAlign: "center",
      fontSize: "12px",
    },
    footerText: {
      margin: "0 0 4px 0",
      color: "#cccccc",
    },
  };

  // =====================================================
  // RENDER FUNCTIONS
  // =====================================================

const renderNavbar = () => {
  const isMobile = window.innerWidth < 768;
  const isMultiColumnLayout = ["6", "8"].includes(
    document.getElementById("TheReactMemeImplementationConnection001")?.dataset.memeBoxLayout || ""
  );

  if (isMobile) {
  return (
    <div
      style={{
        ...styles.navbar,
        display: "flex",
        flexDirection: "row",
        flexWrap: "nowrap",
        overflowX: "hidden",
        gap: 6,
        padding: "6px 8px",
        alignItems: "center"
      }}
    >
      <button style={{ ...styles.navArrowButton, flex: 1, minWidth: 0 }} onClick={(event) => { event.stopPropagation(); showPreviousPost(); }}>
        <img src="/EmojisForUminionWebsite/GreenEmoji013ArrowPreviousPagePost.webp" width="24" />
        Prev
      </button>

      {!isMultiColumnLayout && (
        <button style={{ ...styles.navButton, flex: 1, minWidth: 0 }} onClick={(event) => { event.stopPropagation(); handlePageNavigation(); }}>
          <img src="/EmojisForUminionWebsite/GreenEmoji007UserPost.webp" width="24" />
          {getPageTitle()}
        </button>
      )}

      <button style={{ ...styles.navButton, flex: 1, minWidth: 0 }} onClick={(event) => { event.stopPropagation(); showNextPost(); }}>
        <img src="/EmojisForUminionWebsite/GreenEmoji012ArrowNextPagePost.webp" width="24" />
        Next
      </button>

    </div>
  );
}


  // DESKTOP VERSION (unchanged)
  return (
    <div style={styles.navbar}>
      <div style={styles.navbarContent}>
        {/* your original 2‑row layout */}
        {/* B.) TOP LINE — PREVIOUS / NEXT */}
        <div style={styles.navigationButtons}>
          <button style={styles.navButton} onClick={(event) => { event.stopPropagation(); showPreviousPost(); }}>
            <img
              src="/EmojisForUminionWebsite/GreenEmoji013ArrowPreviousPagePost.webp"
              width="24"
              style={{ marginBottom: 4 }}
            />
            Previous Post
          </button>

          {!isMultiColumnLayout && (
            <button style={styles.navButton} onClick={(event) => { event.stopPropagation(); handlePageNavigation(); }}>
              <img
                src="/EmojisForUminionWebsite/GreenEmoji007UserPost.webp"
                width="24"
                style={{ marginBottom: 4 }}
              />
              {getPageTitle()}
            </button>
          )}

          <button style={styles.navButton} onClick={(event) => { event.stopPropagation(); showNextPost(); }}>
            <img
              src="/EmojisForUminionWebsite/GreenEmoji012ArrowNextPagePost.webp"
              width="24"
              style={{ marginBottom: 4 }}
            />
            Next Post
          </button>
        </div>

      </div>
    </div>
  );
};

   
          

  const renderPostViewer = () => {
    const isMultiColumnLayout = ["6", "8"].includes(
      document.getElementById("TheReactMemeImplementationConnection001")?.dataset.memeBoxLayout || ""
    );

    if (!displayPost) {
      return (
        <div className="meme-post-viewer" style={styles.postViewerContainer}>
          {feedLoaded
            ? <div className="meme-empty-state" style={styles.emptyState}>No posts available</div>
            : <div role="status" aria-label="Loading posts" className="uhub-skeleton" style={{ height: "100%", minHeight: "240px", borderRadius: "8px" }} />}
        </div>
      );
    }

    return (
      <div className="meme-post-viewer" style={{ ...styles.postViewerContainer, position: "relative" }} onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
        {/* ~~22.053 "Shared with you" bar with its own X~~ (out of date, 22.054: a shared link now opens the post's close-up, whose X is at its top right) */}
        {/* ✅ NEW: Stacked images */}
        <div className="meme-images-stack" style={styles.imagesStack}>
          {memeHidden(displayPost) ? (
            <div data-meme-hidden style={{ padding: 16, border: '1px dashed #a16207', borderRadius: 8, color: '#fde68a', textAlign: 'center' }}>
              Hidden by viewers ({(displayPost.downvotes || 0) - (displayPost.upvotes || 0)} more 👎 than 👍).
              <br />
              <button type="button" onClick={() => setShownAnyway(list => [...list, displayPost.id])} style={{ marginTop: 8, background: 'transparent', color: '#fff', border: '1px solid #a16207', borderRadius: 6, padding: '4px 10px' }}>Show anyway</button>
            </div>
          ) : displayPost.images.map((image, idx) => (
  // Key on the post+media identity (not just array index) so React remounts the <video> element on rotation
  // instead of reusing the old DOM node with a stale <source>, which would otherwise leave the previous clip frozen.
  <div key={`${displayPost.id}-${idx}`} style={styles.mediaItem} onClick={() => openZoomModal(idx)}>
    {isVideoFile(image) ? (
      <>
        <video
          key={image}
          data-meme-sound-owner={memeSoundOwner}
          style={styles.postVideo}
          controls={false}
          autoPlay
          loop
          playsInline
          muted={memeMuted}
          onClick={(e) => e.stopPropagation()}
        >
          <source src={image} />
        </video>
        <button type="button" aria-label={memeMuted ? "Unmute MemeBox" : "Mute MemeBox"} aria-pressed={!memeMuted} onClick={e => { e.stopPropagation(); toggleMemeSound(); }} style={{ position: "absolute", bottom: 8, right: 8, zIndex: 2, background: "#000b", color: "#fff", borderRadius: 6, padding: 6 }}>
          {memeMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
      </>
    ) : (
      <img src={image} alt={`post-${idx}`} style={styles.postImage} />
    )}
    {/* ✅ REMOVED: Eye icon button - clicking image still opens zoom modal */}
  </div>
))}
        </div>

        <div className="meme-post-info" style={styles.postInfo}>
  <h2 style={styles.postTitle}>{displayPost.title}</h2>
  <p style={styles.postDescription}>{displayPost.description}</p>
  {displayPost.username && (
    <div style={{
      fontSize: "13px",
      margin: "6px 0 8px 0",
      fontWeight: "500",
    }}>
      By:{" "}
      <button
        style={{
          fontSize: "13px",
          color: "#0099ff",
          fontWeight: "bold",
          backgroundColor: "transparent",
          border: "none",
          cursor: "pointer",
          padding: "0",
          textDecoration: "underline",
        }}
        onClick={() => openUserProfile(displayPost.username)}
      >
        {displayPost.username}
      </button>
    </div>
  )}
</div>

<div className="meme-desktop-votes" style={styles.voteSection}>
  <div className="meme-vote-item" style={{ ...styles.voteCount, cursor: "pointer" }} onClick={(event) => { event.stopPropagation(); handleUpvote(); }} role="button" tabIndex={0}>
    <div style={{ ...styles.voteNumber, pointerEvents: "none" }}>{EMOJIS.UPVOTE_INITIAL} {displayPost.upvotes}</div>
    <div className="meme-vote-label-fit" style={styles.voteLabel}>Upvotes</div>
  </div>
  <div className="meme-vote-item" style={{ ...styles.voteCount, cursor: "pointer" }} onClick={(event) => { event.stopPropagation(); handleDownvote(); }} role="button" tabIndex={0}> 
    <div style={{ ...styles.voteNumber, pointerEvents: "none" }}>{EMOJIS.DOWNVOTE_INITIAL} {displayPost.downvotes}</div>
    <div className="meme-vote-label-fit" style={styles.voteLabel}>Downvotes</div>
  </div>
</div>

<div className="meme-desktop-votes" style={styles.voteSection}>
  {isMultiColumnLayout ? (
    <>
      <div
        className="meme-vote-item"
        style={{ ...styles.voteCount, cursor: "pointer" }}
        onClick={(event) => { event.stopPropagation(); handleFavoriteButtonClick(); }}
        onDoubleClick={(event) => { event.stopPropagation(); handleFavoriteButtonDoubleClick(); }}
        role="button"
        tabIndex={0}
      >
        <div style={{ ...styles.voteNumber, pointerEvents: "none" }}>
          <img src="/EmojisForUminionWebsite/GreenEmoji001ThumbsUpFavorites.webp" width="24" style={{ verticalAlign: "middle" }} />
        </div>
        <div className="meme-vote-label-fit" style={{ ...styles.voteLabel, ...(displayPost.isFavorited ? { color: "#00ff00" } : {}) }}>Favorites</div>
      </div>
      <div className="meme-vote-item" style={{ ...styles.voteCount, cursor: "pointer" }} onClick={(event) => { event.stopPropagation(); openViewCommentsDialog(); }} role="button" tabIndex={0}>
        <div style={{ ...styles.voteNumber, pointerEvents: "none" }}> 
          {EMOJIS.COMMENT_INITIAL} {commentCountOf(displayPost)}
        </div>
        <div className="meme-vote-label-fit" style={styles.voteLabel}>Comments</div>
      </div>
      <div className="meme-vote-item" style={{ ...styles.voteCount, cursor: "pointer" }} onClick={(event) => { event.stopPropagation(); handlePageNavigation(); }} role="button" tabIndex={0}>
        <div style={{ ...styles.voteNumber, pointerEvents: "none" }}>
          <img src="/EmojisForUminionWebsite/GreenEmoji007UserPost.webp" width="24" style={{ verticalAlign: "middle" }} />
        </div>
        <div className="meme-vote-label-fit" style={styles.voteLabel}>{getPageTitle()}</div>
      </div>
    </>
  ) : (
    <>
      <div className="meme-vote-item" style={{ ...styles.voteCount, cursor: "pointer" }} onClick={(event) => { event.stopPropagation(); openViewCommentsDialog(); }} role="button" tabIndex={0}>
        <div style={{ ...styles.voteNumber, pointerEvents: "none" }}> 
          {EMOJIS.COMMENT_INITIAL} {commentCountOf(displayPost)}
        </div>
        <div className="meme-vote-label-fit" style={styles.voteLabel}>Comments</div>
      </div>
      <div
        className="meme-vote-item"
        style={{ ...styles.voteCount, cursor: "pointer" }}
        onClick={(event) => { event.stopPropagation(); handleFavoriteButtonClick(); }}
        onDoubleClick={(event) => { event.stopPropagation(); handleFavoriteButtonDoubleClick(); }}
        role="button"
        tabIndex={0}
      >
        <div style={{ ...styles.voteNumber, pointerEvents: "none" }}>
          <img src="/EmojisForUminionWebsite/GreenEmoji001ThumbsUpFavorites.webp" width="24" style={{ verticalAlign: "middle" }} />
        </div>
        <div className="meme-vote-label-fit" style={{ ...styles.voteLabel, ...(displayPost.isFavorited ? { color: "#00ff00" } : {}) }}>Favorites</div>
      </div>
    </>
  )}
</div>

{/* 22.052 (Salem): Share, at the very bottom right of every post; its link opens this exact post (?uhubmeme=<id>). */}
{displayPost.real && Number.isInteger(displayPost.id) && (
  <div className="meme-share-row" style={{ display: "flex", justifyContent: "flex-end", marginTop: "auto" }}>
    <button type="button" data-meme-share={displayPost.id} aria-label="Share this MemeBox post" title="Share this post"
      onClick={async (event) => {
        event.stopPropagation();
        trackMemeBox("share");
        const text = shareResultText(await sharePost("meme", displayPost.id, displayPost.title));
        if (text) showToast(text);
      }}
      style={{ display: "inline-flex", alignItems: "center", background: "#111", color: "#00ff00", border: "1px solid #00ff00", borderRadius: "6px", padding: "6px 8px", cursor: "pointer" }}>
      <Share2 size={18} />{/* 22.054 (Salem): just the emoji, no word (was "Share") */}
    </button>
  </div>
)}

      </div>
    );
  };

  // ✅ NEW: Zoom Modal
  const renderZoomModal = () => {
  if (!isZoomModalOpen || !displayPost) return null;

  return (
    <div style={styles.overlay} onClick={closeZoomModal}>
      <div style={styles.zoomModalContent} onClick={(e) => e.stopPropagation()} data-meme-closeup>
        {/* 22.054 (Salem): "There shouldnt be the word close just an x and the x button should be in top right." */}
        <button type="button" data-meme-closeup-x aria-label="Close" title="Close" onClick={closeZoomModal}
          style={{ ...styles.closeButton, position: "absolute", top: "8px", right: "8px", zIndex: 2, display: "inline-flex", alignItems: "center", justifyContent: "center", width: "36px", height: "36px", borderRadius: "50%", backgroundColor: "#555555", fontSize: "20px", lineHeight: 1 }}>✕</button>
        {/* ✅ FIXED: Stack all images vertically, CENTER-ALIGNED */}
        <div style={{
          flex: 1,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          marginBottom: "16px",
          padding: "0 8px",
          alignItems: "center",  // ✅ NEW: Center all images horizontally
          justifyContent: "flex-start",
        }}>
          {displayPost.images.map((media, idx) => (
            <div key={`${displayPost.id}-${idx}-${media}`} style={{ position: "relative" }}>
              {isVideoFile(media) ? (
                <video
                  data-meme-sound-owner={memeSoundOwner}
                  style={styles.zoomVideo}
                  controls
                  muted={memeMuted}
                  onVolumeChange={e => { if (e.currentTarget.muted !== memeMuted) setMemeMuted(e.currentTarget.muted); }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <source src={media} />
                </video>
              ) : (
                <img src={(displayPost.originalImages && displayPost.originalImages[idx]) || media} alt={`zoom-${idx}`} style={styles.zoomImage} />
              )}
              {isVideoFile(media) && <button type="button" aria-label={memeMuted ? "Unmute MemeBox" : "Mute MemeBox"} aria-pressed={!memeMuted} onClick={e => { e.stopPropagation(); toggleMemeSound(); }} style={{ position: "absolute", bottom: 44, right: 8, background: "#000b", color: "#fff", borderRadius: 6, padding: 6 }}>{memeMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}</button>}
            </div>
          ))}
        </div>

        {/* ✅ FIXED: Navigation buttons for posts only, not images */}
        {/* 22.054 (Salem): Prev Post · Random · Next Post in the middle, the Share emoji (no word) at the far right;
            ~~✕ Close~~ (the X is at the top right now). */}
        <div style={{ ...styles.zoomControls, position: "relative", alignItems: "center", paddingRight: "52px", paddingLeft: "52px" }} data-meme-closeup-controls>
          <button style={styles.zoomButton_control} onClick={zoomPreviousPost}>
            <img src="/EmojisForUminionWebsite/GreenEmoji013ArrowPreviousPagePost.webp" width="24" /> Prev Post
          </button>
          <button style={styles.zoomButton_control} onClick={() => void zoomRandomPost()} data-meme-random aria-label="Random post" title="Random post">
            🎲 Random
          </button>
          <button style={styles.zoomButton_control} onClick={zoomNextPost}>
            <img src="/EmojisForUminionWebsite/GreenEmoji012ArrowNextPagePost.webp" width="24" /> Next Post
          </button>
          {displayPost.real && Number.isInteger(displayPost.id) && sharedUser && (
            <button type="button" data-meme-closeup-report={displayPost.id} aria-label="Report this MemeBox post" title="Report this post"
              onClick={() => setReportTarget({ context: "meme", postId: displayPost.id, what: displayPost.title || "MemeBox post" })}
              style={{ ...styles.zoomButton_control, position: "absolute", left: 0, padding: "8px 12px", display: "inline-flex", alignItems: "center" }}>
              <Flag size={20} color="#f87171" />
            </button>
          )}
          {displayPost.real && Number.isInteger(displayPost.id) && (
            <button type="button" data-meme-closeup-share={displayPost.id} aria-label="Share this MemeBox post" title="Share this post" onClick={() => void sharePostById(displayPost)}
              style={{ ...styles.zoomButton_control, position: "absolute", right: 0, padding: "8px 12px", display: "inline-flex", alignItems: "center" }}>
              <Share2 size={20} color="#00ff00" />
            </button>
          )}
        </div>
        {reportTarget && <ReportDialog target={reportTarget} onClose={() => setReportTarget(null)} />}
      </div>
    </div>
  );
};

  const renderUploadDialog = () => {
    if (!isUploadDialogOpen) return null;

    return (
      <div style={styles.overlay} onClick={closeUploadDialog}>
        <div style={styles.dialog} onClick={(e) => e.stopPropagation()}>
          <div style={styles.dialogHeader}>
            <h2 style={{ margin: 0, fontSize: "20px" }}>📤 Upload New Meme</h2>
            <button style={styles.closeButton} onClick={closeUploadDialog}>✕</button>
          </div>

          <div style={styles.dialogContent}>
            <div style={styles.formGroup}>
              <label style={styles.label}>{isUploadTitleOptional ? "Meme Title (optional)" : "Meme Title *"}</label>
              <input
                style={styles.input}
                type="text"
                value={uploadTitle}
                disabled={isUploading}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Enter a catchy title..."
              />
            </div>

            <div style={styles.formGroup}>
              <label style={styles.label}>Description</label>
              <textarea
                style={styles.textarea}
                value={uploadDescription}
                disabled={isUploading}
                onChange={(e) => setUploadDescription(e.target.value)}
                placeholder="Tell us about your meme..."
              />
              <span style={styles.characterCount}>{uploadDescription.length} characters</span>
            </div>

            <div style={styles.formGroup}>
              <label style={styles.label}>Upload Images/Videos *</label>
              <input
                style={styles.fileInput}
                type="file"
                multiple
                accept=".mp4,.mov,.gif,.jpg,.jpeg,.png,video/mp4,video/quicktime,image/gif,image/jpeg,image/png"
                disabled={isUploading}
                onChange={handleFileSelect}
              />
              {/* 22.058 (v3.7): in the app, straight from the phone's camera (joins the files already chosen). */}
              <CameraButtons photo video disabled={isUploading} onFiles={(files) => handleFileSelect({ target: { files, value: "" } })} />
              <span style={styles.helpText}>
  {uploadedImages.length}{MAX_UPLOAD_IMAGES === Infinity ? '' : ` / ${MAX_UPLOAD_IMAGES}`} files selected ({sharedUser?.id === 3 ? 'pictures up to 15 MB, videos any size' : 'up to 2 GB per file, pictures 15 MB'}) {/* 22.051: was (Max 50GB per file) */}
  {MAX_UPLOAD_IMAGES === Infinity && uploadedImages.length > 20 ? ` · more than 20: posted as ${Math.ceil(uploadedImages.length / 20)} "." posts of up to 20, 5 minutes apart (title and description are not used)` : ''}
</span>
            </div>

            {uploadedImages.length > 0 && (
              <div style={styles.imagePreviewContainer}>
                <span style={{ fontSize: "13px", fontWeight: "500" }}>Preview:</span>
                <div style={styles.imagePreviewGrid}>
                  {uploadedImages.map((img, idx) => (
                    <div key={idx} style={styles.imagePreviewItem}>
                      {/\.(mp4|mov)$/i.test(img.file.name) ? <video src={img.url} muted preload="metadata" style={styles.imagePreview} /> : <img src={img.url} alt={`preview-${idx}`} style={styles.imagePreview} />}
                      <button style={styles.removeImageButton} onClick={() => removeUploadedImage(idx)}>
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div style={styles.dialogFooter}>
            <button style={styles.cancelButton} disabled={isUploading} onClick={closeUploadDialog}>Cancel</button>
            <button style={styles.submitButton} disabled={isUploading} onClick={submitUpload}>{isUploading ? "Uploading..." : "Upload"}</button>
          </div>
        </div>
      </div>
    );
  };

  const renderCommentDialog = () => {
  if (!isCommentDialogOpen) return null;

  return (
    <div style={styles.overlay} onClick={closeCommentDialog}>
      <div style={styles.dialog} onClick={(e) => e.stopPropagation()}>
        <div style={styles.dialogHeader}>
          <h2 style={{ margin: 0, fontSize: "20px" }}>💬 Add Comment</h2>
          <button style={styles.closeButton} onClick={closeCommentDialog}>
            ✕
          </button>
        </div>

        <div style={styles.dialogContent}>
          <div style={styles.formGroup}>
            <label style={styles.label}>Comment Title *</label>
            <input
              style={styles.input}
              type="text"
              value={commentTitle}
              onChange={(e) => setCommentTitle(e.target.value)}
              placeholder="Brief comment title..."
            />
          </div>

          <div style={styles.formGroup}>
            <label style={styles.label}>Comment *</label>
            <textarea
              style={styles.textarea}
              value={commentDescription}
              onChange={(e) => setCommentDescription(e.target.value)}
              placeholder="Share your thoughts..."
            />
            <span style={styles.characterCount}>
              {commentDescription.length} characters
            </span>
          </div>

          {/* ✅ NEW: Comment Image Upload */}
          <div style={styles.formGroup}>
            <label style={styles.label}>Add Image (Optional)</label>
            <input
              style={styles.fileInput}
              type="file"
              accept="image/jpeg,image/jpg,image/png"
              onChange={handleCommentImageSelect}
            />
            <span style={styles.helpText}>
              Max 1 image. Allowed: JPG, JPEG, PNG
            </span>
          </div>

          {/* ✅ NEW: Image Preview */}
          {commentImageData && (
            <div style={styles.imagePreviewContainer}>
              <span style={{ fontSize: "13px", fontWeight: "500" }}>
                Preview:
              </span>
              <div style={{ position: "relative", marginTop: "8px" }}>
                <img
                  src={commentImageData}
                  alt="comment-preview"
                  style={{
                    maxWidth: "100%",
                    maxHeight: "150px",
                    objectFit: "cover",
                    borderRadius: "6px",
                  }}
                />
                <button
                  style={styles.removeImageButton}
                  onClick={() => setCommentImageData(null)}
                >
                  ✕
                </button>
              </div>
            </div>
          )}
        </div>

        <div style={styles.dialogFooter}>
          <button style={styles.cancelButton} onClick={closeCommentDialog}>
            Cancel
          </button>
          <button style={styles.submitButton} onClick={submitComment}>
            Post Comment
          </button>
        </div>
      </div>
    </div>
  );
};
const renderViewCommentsDialog = () => {
  if (!isViewCommentsDialogOpen) return null;

  return (
    <div style={styles.overlay} onClick={closeViewCommentsDialog}>
      <div style={styles.dialog} onClick={(e) => e.stopPropagation()}>
        <div style={styles.dialogHeader}>
          <h2 style={{ margin: 0, fontSize: "20px" }}>💬 Comments ({commentCountOf(displayPost)})</h2>
          <button style={styles.closeButton} onClick={closeViewCommentsDialog}>✕</button>
        </div>

        <div style={styles.dialogContent}>
          {displayPost && displayPost.comments.length > 0 ? (
            displayPost.comments.map((comment, idx) => (
              <div key={comment.id} style={{ 
                backgroundColor: "#333333", 
                padding: "12px", 
                borderRadius: "8px", 
                marginBottom: "12px",
                borderLeft: "3px solid #0066ff",
              }}>
                {/* Comment header with username, title and timestamp */}
<div
  style={{
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: "8px",
  }}
>
  <div>
  {comment.is_deleted ? (
    <span
      style={{
        fontSize: "12px",
        color: "#999999",
        fontWeight: "bold",
        fontStyle: "italic",
      }}
    >
      Author Deleted Comment
    </span>
  ) : (
    <button
      style={{
        fontSize: "12px",
        color: "#0099ff",
        fontWeight: "bold",
        backgroundColor: "transparent",
        border: "none",
        cursor: "pointer",
        padding: "0",
        textDecoration: "underline",
      }}
      onClick={() => openUserProfile(comment.username)}
    >
      {comment.username}
    </button>
  )}
  <h3
    style={{
      margin: "4px 0 0 0",
      color: "#00ff00",
      fontSize: "14px",
    }}
  >
    {comment.title}
  </h3>
</div>
  <span style={{ fontSize: "11px", color: "#999999" }}>
    {getTimeElapsed(comment.timestamp)}
  </span>
</div>


                
                {/* Comment image if exists */}
           {comment.image && (
  <img
    src={comment.image}
    alt="comment"
    style={{
      width: "100%",
      maxHeight: "150px",
      objectFit: "cover",
      borderRadius: "4px",
      marginBottom: "8px",
      cursor: "pointer",
    }}
    onClick={() => openCommentImageZoom(comment.imageOriginal || comment.image)}
  />
)}
                {/* Comment description - or deleted message */}
<p
  style={{
    margin: "0 0 8px 0",
    fontSize: "13px",
    color: comment.is_deleted ? "#999999" : "#cccccc",
    fontStyle: comment.is_deleted ? "italic" : "normal",
  }}
>
  {comment.is_deleted ? "author deleted comment" : comment.description}
</p>

                {/* Vote section with delete button for owner */}
<div
  style={{
    display: "flex",
    gap: "12px",
    marginTop: "8px",
    paddingTop: "8px",
    borderTop: "1px solid #555555",
    flexWrap: "wrap",
  }}
>
  <button
    style={{
      backgroundColor:
        comment.userVote === 1 ? "#00ff00" : "#555555",
      color: comment.userVote === 1 ? "#000000" : "#ffffff",
      border: "none",
      padding: "4px 8px",
      borderRadius: "4px",
      cursor: "pointer",
      fontSize: "12px",
      fontWeight: "500",
      transition: "all 0.2s",
    }}
    onClick={() => handleCommentVoteWithAPI(comment.id, idx, 1)}
  >
    {EMOJIS.UPVOTE_INITIAL} {comment.upvotes}
  </button>
  <button
    style={{
      backgroundColor:
        comment.userVote === -1 ? "#ff6666" : "#555555",
      color: "#ffffff",
      border: "none",
      padding: "4px 8px",
      borderRadius: "4px",
      cursor: "pointer",
      fontSize: "12px",
      fontWeight: "500",
      transition: "all 0.2s",
    }}
    onClick={() => handleCommentVoteWithAPI(comment.id, idx, -1)}
  >
    {EMOJIS.DOWNVOTE_INITIAL} {comment.downvotes}
  </button>
  {currentUsername === comment.username && (
    <button
      style={{
        backgroundColor: "#ff6666",
        color: "#ffffff",
        border: "none",
        padding: "4px 8px",
        borderRadius: "4px",
        cursor: "pointer",
        fontSize: "12px",
        fontWeight: "500",
        transition: "all 0.2s",
      }}
      onClick={() => handleDeleteComment(comment.id, idx)}
    >
      🗑️ Delete
    </button>
  )}
</div>
              </div>
            ))
          ) : (
            <div style={{ textAlign: "center", color: "#999999", padding: "20px" }}>
              {displayPost && !displayPost.commentsLoaded && commentCountOf(displayPost) > 0 ? "Loading comments…" : "No comments yet. Be the first to comment!"}
            </div>
          )}
        </div>

        <div style={styles.dialogFooter}>
          <button style={styles.submitButton} onClick={() => { closeViewCommentsDialog(); openCommentDialog(); }}>
            Add Comment
          </button>
          <button style={styles.cancelButton} onClick={closeViewCommentsDialog}>Close</button>
        </div>
      </div>
    </div>
  );
};



const renderCommentImageZoomModal = () => {
  if (!isCommentImageZoomOpen || !zoomedCommentImage) return null;

  return (
    <div style={styles.overlay} onClick={closeCommentImageZoom}>
      <div
        style={styles.zoomModalContent}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
            marginBottom: "16px",
            padding: "0 8px",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <img
            src={zoomedCommentImage}
            alt="zoomed-comment"
            style={styles.zoomImage}
          />
        </div>

        <div style={styles.zoomControls}>
          <button
            style={styles.zoomButton_control}
            onClick={closeCommentImageZoom}
          >
            ✕ Close
          </button>
        </div>
      </div>
    </div>
  );
};

const renderUserProfileModal = () => {
  if (!isViewingUserProfile || !viewingUserData) return null;

  // ✅ FIXED: Use the correct MainUhubFeatureV001ForUserProfileModal component
  return (
    <MainUhubFeatureV001ForUserProfileModal
      isOpen={isViewingUserProfile}
      onClose={closeUserProfile}
      user={viewingUserData}
      currentUser={currentUser}
      onProductView={(product) => {
        console.log("[MEMEBOX] Viewing product:", product);
      }}
      onBadgeZoomOpen={(badge) => {
        console.log("[MEMEBOX] Zooming badge:", badge);
      }}
    />
  );
};

  const renderFavoritesDialog = () => {
    if (!isFavoritesGridOpen) return null;

    // If a favorite is selected for detail view
    if (isFavoriteDetailOpen && selectedFavoritePost) {
      return (
        <div style={styles.overlay} onClick={closeFavoritesGrid}>
          <div
            style={{
              backgroundColor: "#222222",
              borderRadius: "12px",
              boxShadow: "0 8px 32px rgba(0, 0, 0, 0.8)",
              maxWidth: "600px",
              width: "100%",
              display: "flex",
              flexDirection: "column",
              maxHeight: "85vh",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={styles.dialogHeader}>
              <h2 style={{ margin: 0, fontSize: "20px" }}>
                {selectedFavoritePost.title}
              </h2>
              <button
                style={styles.closeButton}
                onClick={() => closeFavoriteDetail()}
              >
                ✕
              </button>
            </div>

            {/* Content - STACKED IMAGES WITH OVERFLOW */}
            <div
              style={{
                flex: 1,
                overflow: "auto",
                padding: "20px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "flex-start",
              }}
            >
              {/* Stack all images vertically */}
              {selectedFavoritePost.images.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "16px",
                    width: "100%",
                    alignItems: "center",
                  }}
                >
                  {selectedFavoritePost.images.map((image, idx) => (
                    <div key={`${selectedFavoritePost.id}-${idx}-${image}`} style={{ position: "relative" }}>
                    {isVideoFile(image) ? (
                      <>
                        <video src={image} data-meme-sound-owner={memeSoundOwner} controls muted={memeMuted} playsInline onVolumeChange={e => { if (e.currentTarget.muted !== memeMuted) setMemeMuted(e.currentTarget.muted); }} style={{ maxWidth: "100%", maxHeight: "400px", borderRadius: "8px" }} />
                        <button type="button" aria-label={memeMuted ? "Unmute MemeBox" : "Mute MemeBox"} aria-pressed={!memeMuted} onClick={e => { e.stopPropagation(); toggleMemeSound(); }} style={{ position: "absolute", bottom: 44, right: 8, background: "#000b", color: "#fff", borderRadius: 6, padding: 6 }}>{memeMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}</button>
                      </>
                    ) : <img
                      src={image}
                      alt={`favorite-${idx}`}
                      style={{
                        maxWidth: "100%",
                        maxHeight: "400px",
                        objectFit: "contain",
                        borderRadius: "8px",
                      }}
                    />}
                    </div>
                  ))}
                </div>
              )}

              <p
                style={{
                  fontSize: "13px",
                  color: "#cccccc",
                  textAlign: "center",
                  margin: "16px 0",
                }}
              >
                {selectedFavoritePost.description}
              </p>
            </div>

            {/* Footer */}
            <div style={styles.dialogFooter}>
              <button
                style={{ ...styles.cancelButton, backgroundColor: "#ff6666" }}
                onClick={() => removeFromFavorites(selectedFavoritePost.id)}
              >
                Remove from Favorites
              </button>
              <button
                style={styles.submitButton}
                onClick={() => closeFavoriteDetail()}
              >
                Back
              </button>
              {/* 22.054 (Salem): Share at the far right of every way a post opens (favourites close-up too), emoji only */}
              {selectedFavoritePost.real && Number.isInteger(selectedFavoritePost.id) && (
                <button type="button" data-meme-favorite-share={selectedFavoritePost.id} aria-label="Share this MemeBox post" title="Share this post"
                  onClick={() => void sharePostById(selectedFavoritePost)}
                  style={{ ...styles.submitButton, display: "inline-flex", alignItems: "center", backgroundColor: "#111", color: "#00ff00", border: "1px solid #00ff00" }}>
                  <Share2 size={18} />
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    // Grid view - showing all favorites
    return (
      <div style={styles.overlay} onClick={closeFavoritesGrid}>
        <div
          style={styles.favoritesDialog}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={styles.dialogHeader}>
            <h2 style={{ margin: 0, fontSize: "20px" }}>⭐ Your Favorites</h2>
            <button style={styles.closeButton} onClick={closeFavoritesGrid}>
              ✕
            </button>
          </div>

          <div style={{ flex: 1, overflow: "auto", padding: "16px" }}>
            {favoritesPosts.length > 0 ? (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
                  gap: "16px",
                }}
              >
                {favoritesPosts.map((post) => (
                  <div
                    key={post.id}
                    style={{
                      backgroundColor: "#333333",
                      borderRadius: "8px",
                      overflow: "hidden",
                      cursor: "pointer",
                      transition: "all 0.3s ease",
                    }}
                    onClick={() => {
                      setSelectedFavoritePost(post);
                      setZoomImageIndex(0);
                      setIsFavoriteDetailOpen(true);
                    }}
                  >
                    {isVideoFile(post.images[0]) ? <video src={post.images[0]} muted preload="metadata" style={{ width: "100%", height: "150px", objectFit: "cover" }} /> : <img
                      src={post.images[0]}
                      alt={post.title}
                      style={{
                        width: "100%",
                        height: "150px",
                        objectFit: "cover",
                      }}
                    />}
                    <div style={{ padding: "12px" }}>
                      <h3
                        style={{
                          margin: "0 0 6px 0",
                          fontSize: "13px",
                          fontWeight: "bold",
                          color: "#00ff00",
                        }}
                      >
                        {post.title}
                      </h3>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div
                style={{
                  textAlign: "center",
                  color: "#999999",
                  padding: "40px 20px",
                }}
              >
                No favorites yet. Start favoriting memes! ⭐
              </div>
            )}
          </div>

          <div style={styles.dialogFooter}>
            <button style={styles.cancelButton} onClick={closeFavoritesGrid}>
              Close
            </button>
          </div>
        </div>
      </div>
    );
  };
  
  
  
  const renderFooter = () => (
    <div style={styles.footer}>
      <p style={styles.footerText}>A GGEMMMS#25 Creation: "The MemeBox"</p>
    </div>
  );

  // =====================================================
  // MAIN RENDER
  // =====================================================

  return (
    <div
      className={embedded ? "meme-embedded" : undefined}
      style={styles.container}
      onMouseEnter={() => setIsMemeBoxHovered(true)}
      onMouseLeave={() => setIsMemeBoxHovered(false)}
    >
      {toastMessage && (
        <div
          role="alert"
          style={{
            position: "fixed",
            right: "20px",
            bottom: "20px",
            zIndex: 1000003,
            maxWidth: "min(360px, calc(100vw - 40px))",
            padding: "14px 16px",
            backgroundColor: "#3f464f",
            color: "#d1d5db",
            border: "1px solid #64748b",
            borderRadius: "6px",
            boxShadow: "0 8px 24px rgba(0, 0, 0, 0.45)",
            fontSize: "14px",
            lineHeight: 1.4,
          }}
          onMouseEnter={() => {
            if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
          }}
          onMouseLeave={() => {
            toastTimerRef.current = window.setTimeout(() => {
              setToastMessage("");
              toastTimerRef.current = null;
            }, 5000);
          }}
        >
          <div>{toastMessage}</div>
          <button
            type="button"
            onClick={() => {
              if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
              toastTimerRef.current = null;
              setToastMessage("");
            }}
            style={{
              marginTop: "10px",
              padding: "6px 12px",
              backgroundColor: "#f59e0b",
              color: "#000000",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
              fontWeight: "bold",
            }}
          >
            OK
          </button>
        </div>
      )}
      <div className="meme-desktop-navbar">{renderNavbar()}</div>
      <div className="meme-mobile-shell">
        {embedded && <div className="meme-mobile-rail meme-mobile-rail-left">
          <button type="button" aria-label="Previous meme" onClick={showPreviousPost}><img src="/EmojisForUminionWebsite/GreenEmoji013ArrowPreviousPagePost.webp" alt="" /><span>Prev</span></button>
          <button type="button" aria-label="Upload meme" onClick={openUploadDialog}><img src="/EmojisForUminionWebsite/GreenEmoji010UploadIcon.webp" alt="" /><span>Upload</span></button>
          <div className="meme-mobile-rail-spacer" />
          <button type="button" aria-label="Upvote meme" disabled={!displayPost} onClick={handleUpvote}><span>{EMOJIS.UPVOTE_INITIAL}</span><span>Upvote {displayPost?.upvotes ?? 0}</span></button>
          <button type="button" aria-label="Meme comments" disabled={!displayPost} onClick={openViewCommentsDialog}><span>{EMOJIS.COMMENT_INITIAL}</span><span>Comment {commentCountOf(displayPost)}</span></button>
        </div>}
        {renderPostViewer()}
        {embedded && <div className="meme-mobile-rail meme-mobile-rail-right">
          <button type="button" aria-label="Next meme" onClick={showNextPost}><img src="/EmojisForUminionWebsite/GreenEmoji012ArrowNextPagePost.webp" alt="" /><span>Next</span></button>
          <button type="button" aria-label="Meme user posts" onClick={handlePageNavigation}><img src="/EmojisForUminionWebsite/GreenEmoji007UserPost.webp" alt="" /><span>{getPageTitle()}</span></button>
          <div className="meme-mobile-rail-spacer" />
          <button type="button" aria-label="Downvote meme" disabled={!displayPost} onClick={handleDownvote}><span>{EMOJIS.DOWNVOTE_INITIAL}</span><span>Downvote {displayPost?.downvotes ?? 0}</span></button>
          <button type="button" aria-label="Meme favorites" aria-pressed={!!displayPost?.isFavorited} disabled={!displayPost} onClick={handleFavoriteButtonClick} onDoubleClick={handleFavoriteButtonDoubleClick}><img src="/EmojisForUminionWebsite/GreenEmoji001ThumbsUpFavorites.webp" alt="" /><span>Favorites</span></button>
        </div>}
      </div>
      {renderZoomModal()}
      {!hideFooter && renderFooter()}
      {renderUploadDialog()}
      {renderCommentDialog()}
      {renderViewCommentsDialog()}
      {renderCommentImageZoomModal()}
{renderUserProfileModal()}
{renderFavoritesDialog()}
      {renderUserProfileModal()}
    </div>
  );
}
