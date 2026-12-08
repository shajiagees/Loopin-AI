import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Flag,
  Flame,
  Heart,
  MessageSquare,
  Send,
  Share2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  addPostCommentDoc,
  createCommunityPostDoc,
  reportCommunityPost,
} from '../services/campusDb';
import {
  formatRoleLabel,
  type CommunityPost,
  type PostComment,
  type UserPublicProfile,
  type UserRole,
} from '../types';

interface CommunityViewProps {
  user: User;
  role: UserRole;
  publicProfile: UserPublicProfile;
  posts: CommunityPost[];
}

export const CommunityView: React.FC<CommunityViewProps> = ({
  user,
  role,
  publicProfile,
  posts,
}) => {
  const [filterType, setFilterType] = useState<'all' | CommunityPost['postType']>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'trending'>('recent');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [postType, setPostType] = useState<CommunityPost['postType']>('discussion');
  const [isOfficial, setIsOfficial] = useState(false);
  const [posting, setPosting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, PostComment[]>>({});
  const [commentInput, setCommentInput] = useState('');
  const [reportingPost, setReportingPost] = useState<CommunityPost | null>(null);
  const [reportReason, setReportReason] = useState('');

  const visiblePosts = useMemo(() => {
    const filtered = posts.filter((p) => {
      const canSee = p.approvalStatus === 'approved' || role === 'college_admin' || p.authorUid === user.uid;
      if (!canSee) return false;
      if (p.approvalStatus === 'removed') return false;
      if (filterType !== 'all' && p.postType !== filterType) return false;
      return true;
    });
    if (sortBy === 'trending') {
      return [...filtered].sort((a, b) => b.likesCount + b.commentsCount * 2 - (a.likesCount + a.commentsCount * 2));
    }
    return [...filtered].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [posts, role, user.uid, filterType, sortBy]);

  function showToast(msg: string) {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  }

  async function handleCreatePost(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setPosting(true);
    try {
      const canPublishOfficial = role !== 'student';
      const approvalStatus = isOfficial && !canPublishOfficial ? 'pending' : 'approved';
      await createCommunityPostDoc({
        authorUid: user.uid,
        authorName: publicProfile.displayName,
        authorRole: role,
        collegeName: publicProfile.collegeName,
        title: title.trim(),
        content: content.trim(),
        imageUrl: imageUrl.trim() || undefined,
        postType,
        isOfficial,
        approvalStatus,
      });
      setTitle('');
      setContent('');
      setImageUrl('');
      setIsOfficial(false);
      showToast(
        approvalStatus === 'pending'
          ? 'Official announcement submitted for College Administrator approval.'
          : 'Post published to campus feed.'
      );
    } finally {
      setPosting(false);
    }
  }

  async function handleLikePost(post: CommunityPost) {
    await updateDoc(doc(db, 'community_posts', post.id), {
      likesCount: post.likesCount + 1,
      updatedAt: new Date().toISOString(),
    });
  }

  async function toggleComments(postId: string) {
    if (expandedPostId === postId) {
      setExpandedPostId(null);
      return;
    }
    setExpandedPostId(postId);
    try {
      const snap = await getDocs(
        query(collection(db, 'community_posts', postId, 'comments'), orderBy('createdAt', 'asc'))
      );
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: snap.docs.map((d) => d.data() as PostComment),
      }));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `community_posts/${postId}/comments`);
    }
  }

  async function handleAddComment(post: CommunityPost) {
    if (!commentInput.trim()) return;
    const newComment = await addPostCommentDoc(
      post,
      user.uid,
      publicProfile.displayName,
      commentInput.trim()
    );
    setCommentsByPost((prev) => ({
      ...prev,
      [post.id]: [...(prev[post.id] || []), newComment],
    }));
    setCommentInput('');
  }

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!reportingPost || !reportReason.trim()) return;
    await reportCommunityPost(reportingPost, user.uid, reportReason.trim());
    setReportingPost(null);
    setReportReason('');
    showToast('Content report submitted to College Administrators for review.');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Campus Community Feed
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Discuss hackathon teams, club updates, department notices, and verified campus announcements.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Composer */}
        <form
          onSubmit={(e) => void handleCreatePost(e)}
          className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Create Campus Post
          </h2>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Headline..."
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
          <textarea
            required
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Share a campus update, team invite, or department question..."
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
          <input
            type="url"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            placeholder="Image URL (optional)"
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
          <div className="flex items-center justify-between gap-2">
            <select
              value={postType}
              onChange={(e) => setPostType(e.target.value as CommunityPost['postType'])}
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="discussion">Discussion</option>
              <option value="announcement">Announcement</option>
              <option value="event_share">Event Share</option>
            </select>
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={isOfficial}
                onChange={(e) => setIsOfficial(e.target.checked)}
                className="rounded border-slate-300"
              />
              Official Notice
            </label>
          </div>
          {isOfficial && role === 'student' && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              Official announcements submitted by students require Admin approval before appearing publicly.
            </p>
          )}
          <button
            type="submit"
            disabled={posting}
            className="w-full py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
          >
            {posting ? 'Publishing...' : 'Publish Post'}
          </button>
        </form>

        {/* Feed */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(['all', 'discussion', 'announcement', 'event_share'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterType(t)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap shrink-0 ${
                    filterType === t
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {t.replace('_', ' ')}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSortBy(sortBy === 'recent' ? 'trending' : 'recent')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 rounded-md whitespace-nowrap shrink-0"
            >
              <Flame className="w-3.5 h-3.5 text-amber-500" />
              Sort: {sortBy === 'trending' ? 'Trending' : 'Most Recent'}
            </button>
          </div>

          {visiblePosts.map((post) => {
            const comments = commentsByPost[post.id] || [];
            const isExpanded = expandedPostId === post.id;
            return (
              <article
                key={post.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {post.authorName} ({formatRoleLabel(post.authorRole)}) · {post.collegeName} ·{' '}
                      {post.postType.replace('_', ' ')}
                    </p>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-1 flex items-center gap-1.5">
                      <span>{post.title}</span>
                      {post.isOfficial && post.approvalStatus === 'approved' && (
                        <BadgeCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                    </h3>
                  </div>
                  {post.approvalStatus !== 'approved' && (
                    <span className="text-xs font-medium text-amber-600 dark:text-amber-400 capitalize">
                      {post.approvalStatus}
                    </span>
                  )}
                </div>

                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {post.content}
                </p>

                {post.imageUrl && (
                  <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 max-h-72">
                    <img
                      src={post.imageUrl}
                      alt={post.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleLikePost(post)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    >
                      <Heart className="w-3.5 h-3.5" />
                      <span className="font-mono tabular-nums">{post.likesCount}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleComments(post.id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span className="font-mono tabular-nums">{post.commentsCount}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(`${post.title}\n${post.content}`);
                        showToast('Post text copied.');
                      }}
                      aria-label="Share post"
                      className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setReportingPost(post)}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    Report
                  </button>
                </div>

                {isExpanded && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    {comments.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No comments yet. Start the discussion.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {comments.map((c) => (
                          <div
                            key={c.id}
                            className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-xs space-y-0.5"
                          >
                            <p className="font-semibold text-slate-800 dark:text-slate-200">
                              {c.authorName}
                            </p>
                            <p className="text-slate-600 dark:text-slate-300">{c.content}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={commentInput}
                        onChange={(e) => setCommentInput(e.target.value)}
                        placeholder="Write a reply..."
                        className="flex-1 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => void handleAddComment(post)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 rounded-lg"
                      >
                        <Send className="w-3 h-3" />
                        Reply
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>

      {/* Report Modal */}
      {reportingPost && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void submitReport(e)}
            className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Report Post for Moderation
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Reporting: "{reportingPost.title}"
            </p>
            <textarea
              required
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Explain why this post violates campus community guidelines..."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportingPost(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
              >
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
