import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AtSign,
  Check,
  Edit,
  MessageSquare,
  Reply,
  Send,
  SmilePlus,
  Trash2,
  X
} from 'lucide-react';
import type { ChatMention, ChatMessage, Profile } from './types';
import {
  deleteOwnStreamChatMessage,
  editStreamChatMessage,
  listStreamMentionCandidates,
  LIVE_CHAT_EMOJIS,
  moderateStreamChatMessage,
  sendStreamChatMessage,
  toggleStreamChatReaction,
  type ChatMentionCandidate
} from './liveBroadcastService';

interface LiveStreamChatPanelProps {
  streamId: string;
  streamStatus: string;
  currentProfile: Profile | null;
  messages: ChatMessage[];
  onMessagesChange: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  moderatorMode?: boolean;
  onStatusNotice?: (msg: string) => void;
  heightClassName?: string;
}

function renderMessageWithMentions(
  text: string,
  mentions?: ChatMention[],
  currentProfileId?: string
): React.ReactNode {
  const safeText = text || '';
  const mentionList = (mentions || []).filter(m => m?.display_name?.trim());
  if (mentionList.length === 0) {
    return safeText;
  }

  const escapedNames = mentionList
    .map(m => m.display_name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .sort((a, b) => b.length - a.length);

  if (escapedNames.length === 0) return safeText;

  const pattern = new RegExp(`(@(?:${escapedNames.join('|')}))`, 'gi');
  const parts = safeText.split(pattern);

  return parts.map((part, idx) => {
    if (!part.startsWith('@')) {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }
    const matched = mentionList.find(
      m => `@${m.display_name.trim()}`.toLowerCase() === part.toLowerCase()
    );
    if (!matched) {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }
    const isSelfTag = Boolean(currentProfileId && matched.profile_id === currentProfileId);
    return (
      <span
        key={idx}
        className={`font-bold px-1 py-0.5 rounded ${
          isSelfTag
            ? 'bg-indigo-600 text-white'
            : 'bg-indigo-50 text-indigo-700'
        }`}
      >
        {part}
      </span>
    );
  });
}

export const LiveStreamChatPanel: React.FC<LiveStreamChatPanelProps> = ({
  streamId,
  streamStatus,
  currentProfile,
  messages,
  onMessagesChange,
  moderatorMode = false,
  onStatusNotice,
  heightClassName = 'h-[480px] lg:h-[600px]'
}) => {
  const isLive = streamStatus === 'live';
  const isEnded = streamStatus === 'ended' || streamStatus === 'cancelled';

  const [newText, setNewText] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [pendingMentions, setPendingMentions] = useState<ChatMention[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStartIdx, setMentionStartIdx] = useState<number>(-1);
  const [mentionCandidates, setMentionCandidates] = useState<ChatMentionCandidate[]>([]);

  const [emojiPickerForId, setEmojiPickerForId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteMsgId, setConfirmDeleteMsgId] = useState<string | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Build local participant pool from visible chat messages so active chatters are always quickly taggable
  const localParticipants = useMemo(() => {
    const map = new Map<string, ChatMentionCandidate>();
    messages.forEach(msg => {
      const pid = msg.sender_profile_id || msg.user_id;
      if (!pid || !msg.profile) return;
      if (!map.has(pid)) {
        map.set(pid, {
          id: pid,
          first_name: msg.profile.first_name || 'Member',
          last_name: msg.profile.last_name || '',
          avatar_url: msg.profile.avatar_url,
          primary_role: msg.profile.primary_role
        });
      }
    });
    return Array.from(map.values());
  }, [messages]);

  useEffect(() => {
    if (mentionQuery === null || !streamId || !currentProfile) {
      return;
    }

    let active = true;
    const loadCandidates = async () => {
      const remote = await listStreamMentionCandidates(streamId, mentionQuery);
      if (!active) return;

      const merged = new Map<string, ChatMentionCandidate>();
      localParticipants.forEach(p => {
        const full = `${p.first_name} ${p.last_name}`.toLowerCase();
        if (!mentionQuery || full.includes(mentionQuery.toLowerCase())) {
          merged.set(p.id, p);
        }
      });
      remote.forEach(p => {
        if (!merged.has(p.id)) merged.set(p.id, p);
      });

      const list = Array.from(merged.values()).filter(p => p.id !== currentProfile.id);
      setMentionCandidates(list.slice(0, 8));
    };

    void loadCandidates();
    return () => {
      active = false;
    };
  }, [mentionQuery, streamId, currentProfile?.id, localParticipants]);

  const handleInputChange = (val: string, cursorPos?: number | null) => {
    setNewText(val);
    const caret = typeof cursorPos === 'number' ? cursorPos : val.length;
    const beforeCaret = val.slice(0, caret);
    const match = beforeCaret.match(/(?:^|\s)@([^\s@]{0,30})$/);
    if (match) {
      const queryText = match[1] || '';
      const atIdx = beforeCaret.lastIndexOf('@');
      setMentionQuery(queryText);
      setMentionStartIdx(atIdx);
    } else {
      setMentionQuery(null);
      setMentionStartIdx(-1);
    }
  };

  const openMentionPickerManually = () => {
    if (!isLive || !currentProfile) return;
    const nextVal = newText && !newText.endsWith(' ') ? `${newText} @` : `${newText}@`;
    setNewText(nextVal);
    setMentionQuery('');
    setMentionStartIdx(nextVal.length - 1);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
  };

  const handleSelectMention = (candidate: ChatMentionCandidate) => {
    const displayName = `${candidate.first_name} ${candidate.last_name}`.trim() || 'Member';
    const tagToken = `@${displayName} `;
    let updatedText = newText;

    if (mentionStartIdx >= 0 && mentionStartIdx < newText.length) {
      const afterAt = newText.slice(mentionStartIdx);
      const tokenEndMatch = afterAt.match(/^@[^\s]*/);
      const replaceLen = tokenEndMatch ? tokenEndMatch[0].length : 1;
      updatedText =
        newText.slice(0, mentionStartIdx) +
        tagToken +
        newText.slice(mentionStartIdx + replaceLen);
    } else {
      updatedText = `${newText}${newText && !newText.endsWith(' ') ? ' ' : ''}${tagToken}`;
    }

    setNewText(updatedText);
    setPendingMentions(prev =>
      prev.some(m => m.profile_id === candidate.id)
        ? prev
        : [...prev, { profile_id: candidate.id, display_name: displayName }]
    );
    setMentionQuery(null);
    setMentionStartIdx(-1);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLive || !currentProfile || !newText.trim() || sending) return;

    const draft = newText.trim();
    const activeMentions = pendingMentions.filter(m =>
      draft.toLowerCase().includes(`@${m.display_name.toLowerCase()}`)
    );
    const parentId = replyingTo?.id || null;

    setNewText('');
    setPendingMentions([]);
    setReplyingTo(null);
    setMentionQuery(null);
    setChatError(null);
    setSending(true);

    try {
      const created = await sendStreamChatMessage(streamId, currentProfile, draft, {
        replyToMessageId: parentId,
        mentions: activeMentions
      });
      onMessagesChange(prev => (prev.some(m => m.id === created.id) ? prev : [...prev, created]));
      setTimeout(() => {
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
        }
      }, 30);
    } catch (err: any) {
      setNewText(draft);
      setPendingMentions(activeMentions);
      setChatError(err?.message || 'Unable to send message right now.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleReaction = async (msg: ChatMessage, emoji: string) => {
    if (!isLive || !currentProfile) return;
    setEmojiPickerForId(null);
    setChatError(null);

    // Optimistic reaction toggle
    const previousReactions = msg.reactions || {};
    const currentReactors = previousReactions[emoji] || [];
    const hasReacted = currentReactors.includes(currentProfile.id);
    const nextReactors = hasReacted
      ? currentReactors.filter(id => id !== currentProfile.id)
      : [...currentReactors, currentProfile.id];
    const nextReactions = { ...previousReactions };
    if (nextReactors.length === 0) {
      delete nextReactions[emoji];
    } else {
      nextReactions[emoji] = nextReactors;
    }

    onMessagesChange(prev =>
      prev.map(item => (item.id === msg.id ? { ...item, reactions: nextReactions } : item))
    );

    try {
      const updated = await toggleStreamChatReaction(msg.id, emoji);
      onMessagesChange(prev =>
        prev.map(item =>
          item.id === msg.id
            ? { ...item, ...updated, profile: updated.profile || item.profile }
            : item
        )
      );
    } catch (err: any) {
      // Rollback on failure
      onMessagesChange(prev =>
        prev.map(item => (item.id === msg.id ? { ...item, reactions: previousReactions } : item))
      );
      setChatError(err?.message || 'Unable to update emoji reaction.');
    }
  };

  const handleStartEdit = (msg: ChatMessage) => {
    setEditingMsgId(msg.id);
    setEditDraft(msg.message);
    setConfirmDeleteMsgId(null);
    setEmojiPickerForId(null);
    setChatError(null);
  };

  const handleSaveEdit = async (msg: ChatMessage) => {
    const trimmed = editDraft.trim();
    if (!trimmed || savingEdit) return;
    if (trimmed === msg.message.trim()) {
      setEditingMsgId(null);
      return;
    }

    setSavingEdit(true);
    setChatError(null);
    try {
      const remainingMentions = (msg.mentions || []).filter(m =>
        trimmed.toLowerCase().includes(`@${m.display_name.toLowerCase()}`)
      );
      const updated = await editStreamChatMessage(msg.id, trimmed, remainingMentions);
      onMessagesChange(prev =>
        prev.map(item =>
          item.id === msg.id
            ? { ...item, ...updated, profile: updated.profile || item.profile }
            : item
        )
      );
      setEditingMsgId(null);
      onStatusNotice?.('Comment updated.');
    } catch (err: any) {
      setChatError(err?.message || 'Unable to edit comment.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteOwn = async (msg: ChatMessage) => {
    setChatError(null);
    try {
      const updated = await deleteOwnStreamChatMessage(msg.id);
      setConfirmDeleteMsgId(null);
      onMessagesChange(prev =>
        moderatorMode
          ? prev.map(item =>
              item.id === msg.id
                ? { ...item, ...updated, profile: updated.profile || item.profile }
                : item
            )
          : prev.filter(item => item.id !== msg.id)
      );
      onStatusNotice?.('Comment deleted.');
    } catch (err: any) {
      setChatError(err?.message || 'Unable to delete comment.');
    }
  };

  const handleModerate = async (msg: ChatMessage, status: 'visible' | 'hidden') => {
    setChatError(null);
    try {
      const updated = await moderateStreamChatMessage(msg.id, status);
      onMessagesChange(prev =>
        prev.map(item =>
          item.id === msg.id ? { ...item, status: updated.status } : item
        )
      );
      onStatusNotice?.(`Chat message marked as ${status}.`);
    } catch (err: any) {
      setChatError(err?.message || 'Unable to moderate chat message.');
    }
  };

  const jumpToMessage = (messageId?: string | null) => {
    if (!messageId) return;
    const node = messageRefs.current[messageId];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(messageId);
      setTimeout(() => {
        setHighlightedMsgId(prev => (prev === messageId ? null : prev));
      }, 1600);
    }
  };

  const visibleMessages = useMemo(
    () =>
      moderatorMode
        ? messages
        : messages.filter(m => !m.status || m.status === 'visible'),
    [messages, moderatorMode]
  );

  return (
    <div className={`bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm flex flex-col ${heightClassName} overflow-hidden min-w-0`}>
      <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare size={16} className="text-indigo-600 shrink-0" />
          <h4 className="font-bold text-slate-800 text-sm truncate">
            {moderatorMode ? 'Sanctuary Chat & Moderation' : 'Sanctuary Live Chat'}
          </h4>
        </div>
        <div className="flex items-center gap-2 shrink-0 text-[11px] font-bold">
          <span className="text-slate-400 tabular-nums">{visibleMessages.length}</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className={`uppercase ${isLive ? 'text-emerald-700' : 'text-slate-500'}`}>
            {isLive ? 'Open' : isEnded ? 'Closed' : 'Standby'}
          </span>
        </div>
      </div>

      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3">
        {visibleMessages.length === 0 ? (
          <div className="text-center py-10 space-y-1">
            <p className="text-xs font-bold text-slate-600">No messages yet</p>
            <p className="text-[11px] text-slate-400">
              {isLive
                ? 'Share a greeting, react with an emoji, or tag a church member with @.'
                : isEnded
                  ? 'This broadcast has ended and live chat is closed.'
                  : 'Live chat opens when the broadcast goes live.'}
            </p>
          </div>
        ) : (
          visibleMessages.map(msg => {
            const senderId = msg.sender_profile_id || msg.user_id;
            const isOwn = Boolean(currentProfile?.id && senderId === currentProfile.id);
            const isModerated = Boolean(msg.status && msg.status !== 'visible');
            const isSelfMentioned = Boolean(
              currentProfile?.id && msg.mentions?.some(m => m.profile_id === currentProfile.id)
            );
            const reactionEntries = (Object.entries(msg.reactions || {}) as [string, unknown][]).filter(
              (entry): entry is [string, string[]] => Array.isArray(entry[1]) && entry[1].length > 0
            );
            const isEditing = editingMsgId === msg.id;
            const isHighlighted = highlightedMsgId === msg.id;

            return (
              <div
                key={msg.id}
                ref={el => {
                  messageRefs.current[msg.id] = el;
                }}
                className={`flex gap-2.5 min-w-0 rounded-xl p-1.5 transition-colors ${
                  isHighlighted
                    ? 'bg-amber-50 ring-1 ring-amber-300'
                    : isSelfMentioned && !isModerated
                      ? 'bg-indigo-50/60'
                      : ''
                } ${isModerated ? 'opacity-60' : ''}`}
              >
                <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center flex-shrink-0 overflow-hidden mt-0.5">
                  {msg.profile?.avatar_url ? (
                    <img
                      src={msg.profile.avatar_url}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    msg.profile?.first_name?.[0] || 'M'
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {msg.profile?.first_name || 'Member'} {msg.profile?.last_name || ''}
                      </span>
                      {isOwn && (
                        <span className="text-[10px] font-bold text-indigo-600 shrink-0">You</span>
                      )}
                      {isSelfMentioned && !isOwn && (
                        <span className="text-[10px] font-bold text-indigo-700 shrink-0">Tagged you</span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 shrink-0 tabular-nums">
                      {msg.edited_at && <span title={`Edited ${new Date(msg.edited_at).toLocaleString()}`}>(edited)</span>}
                      <span>
                        {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>

                  {/* Quoted parent reply */}
                  {msg.reply_preview && (
                    <button
                      type="button"
                      onClick={() => jumpToMessage(msg.reply_to_message_id || msg.reply_preview?.id)}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/70 border border-slate-200 text-[11px] text-slate-600 transition-colors cursor-pointer"
                    >
                      <span className="font-bold text-slate-700 block truncate">
                        Replying to {msg.reply_preview.sender_name}
                      </span>
                      <span className="line-clamp-1 text-slate-500">{msg.reply_preview.snippet}</span>
                    </button>
                  )}

                  {/* Message body or inline edit input */}
                  {isEditing ? (
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={editDraft}
                        onChange={e => setEditDraft(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSaveEdit(msg);
                          } else if (e.key === 'Escape') {
                            setEditingMsgId(null);
                          }
                        }}
                        autoFocus
                        maxLength={2000}
                        className="w-full min-h-[36px] px-2.5 py-1.5 text-xs bg-white border border-indigo-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={savingEdit || !editDraft.trim()}
                          onClick={() => void handleSaveEdit(msg)}
                          className="min-h-[28px] px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold hover:bg-indigo-700 disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check size={12} />
                          <span>{savingEdit ? 'Saving…' : 'Save'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingMsgId(null)}
                          className="min-h-[28px] px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 text-[11px] font-bold hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-100 break-words leading-relaxed">
                      {isModerated ? (
                        <span className="italic text-slate-500">
                          [{msg.status === 'hidden' ? 'Hidden by moderator' : 'Removed'}] {msg.message}
                        </span>
                      ) : (
                        renderMessageWithMentions(msg.message, msg.mentions, currentProfile?.id)
                      )}
                    </div>
                  )}

                  {/* Emoji reaction counts */}
                  {reactionEntries.length > 0 && !isModerated && (
                    <div className="flex flex-wrap items-center gap-1">
                      {reactionEntries.map(([emoji, userIds]) => {
                        const mine = Boolean(currentProfile?.id && userIds.includes(currentProfile.id));
                        return (
                          <button
                            key={emoji}
                            type="button"
                            disabled={!isLive || !currentProfile}
                            onClick={() => void handleToggleReaction(msg, emoji)}
                            className={`min-h-[26px] px-2 py-0.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors tabular-nums ${
                              mine
                                ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            } ${isLive && currentProfile ? 'cursor-pointer' : 'cursor-default opacity-80'}`}
                          >
                            <span>{emoji}</span>
                            <span>{userIds.length}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Action bar (React, Reply, Edit/Delete own, Moderate) */}
                  {!isEditing && (
                    <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-semibold text-slate-500">
                      {isLive && currentProfile && !isModerated && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setEmojiPickerForId(prev => (prev === msg.id ? null : msg.id))
                            }
                            className="inline-flex items-center gap-1 hover:text-indigo-700 cursor-pointer py-0.5"
                            title="React with emoji"
                          >
                            <SmilePlus size={12} />
                            <span>React</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setReplyingTo(msg);
                              setEmojiPickerForId(null);
                              setTimeout(() => inputRef.current?.focus(), 10);
                            }}
                            className="inline-flex items-center gap-1 hover:text-indigo-700 cursor-pointer py-0.5"
                          >
                            <Reply size={12} />
                            <span>Reply</span>
                          </button>
                        </>
                      )}

                      {isLive && isOwn && !isModerated && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStartEdit(msg)}
                            className="inline-flex items-center gap-1 hover:text-indigo-700 cursor-pointer py-0.5"
                          >
                            <Edit size={11} />
                            <span>Edit</span>
                          </button>

                          {confirmDeleteMsgId === msg.id ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDeleteOwn(msg)}
                                className="text-rose-600 font-bold hover:underline cursor-pointer"
                              >
                                Confirm delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMsgId(null)}
                                className="text-slate-500 hover:underline cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMsgId(msg.id)}
                              className="inline-flex items-center gap-1 hover:text-rose-600 cursor-pointer py-0.5"
                            >
                              <Trash2 size={11} />
                              <span>Delete</span>
                            </button>
                          )}
                        </>
                      )}

                      {moderatorMode && msg.status !== 'removed' && (
                        msg.status === 'hidden' ? (
                          <button
                            type="button"
                            onClick={() => void handleModerate(msg, 'visible')}
                            className="text-emerald-700 font-bold hover:underline cursor-pointer ml-auto"
                          >
                            Restore
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleModerate(msg, 'hidden')}
                            className="text-rose-600 font-bold hover:underline cursor-pointer ml-auto"
                          >
                            Hide
                          </button>
                        )
                      )}
                    </div>
                  )}

                  {/* Quick emoji selector row */}
                  {emojiPickerForId === msg.id && isLive && currentProfile && (
                    <div className="flex flex-wrap items-center gap-1 p-1.5 bg-white border border-slate-200 rounded-xl shadow-sm">
                      {LIVE_CHAT_EMOJIS.map(emoji => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => void handleToggleReaction(msg, emoji)}
                          className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-sm cursor-pointer transition-transform active:scale-90"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {chatError && (
        <div className="px-3 py-1.5 bg-rose-50 border-t border-rose-100 text-[11px] font-semibold text-rose-700 flex items-center justify-between gap-2">
          <span className="truncate">{chatError}</span>
          <button type="button" onClick={() => setChatError(null)} className="shrink-0 cursor-pointer">
            <X size={12} />
          </button>
        </div>
      )}

      {/* @Mention Tagging Autocomplete Drawer */}
      {isLive && currentProfile && mentionQuery !== null && (
        <div className="border-t border-slate-200 bg-slate-50 max-h-44 overflow-y-auto divide-y divide-slate-100">
          <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between">
            <span>Tag a member {mentionQuery ? `matching "${mentionQuery}"` : ''}</span>
            <button
              type="button"
              onClick={() => setMentionQuery(null)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X size={12} />
            </button>
          </div>
          {mentionCandidates.length === 0 ? (
            <div className="px-3 py-2 text-xs text-slate-400">No matching members found.</div>
          ) : (
            mentionCandidates.map(candidate => (
              <button
                key={candidate.id}
                type="button"
                onClick={() => handleSelectMention(candidate)}
                className="w-full px-3 py-2 text-left hover:bg-indigo-50 flex items-center gap-2.5 text-xs transition-colors cursor-pointer"
              >
                <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 font-bold text-[10px] flex items-center justify-center shrink-0 overflow-hidden">
                  {candidate.avatar_url ? (
                    <img src={candidate.avatar_url} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    candidate.first_name?.[0] || 'M'
                  )}
                </div>
                <span className="font-bold text-slate-800 truncate">
                  {candidate.first_name} {candidate.last_name}
                </span>
              </button>
            ))
          )}
        </div>
      )}

      {/* Active Reply Banner */}
      {isLive && replyingTo && (
        <div className="px-3 py-2 bg-indigo-50/70 border-t border-indigo-100 flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <span className="font-bold text-indigo-800 block truncate">
              Replying to {replyingTo.profile?.first_name || 'Member'} {replyingTo.profile?.last_name || ''}
            </span>
            <span className="text-[11px] text-slate-600 block truncate">{replyingTo.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setReplyingTo(null)}
            aria-label="Cancel reply"
            className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <form onSubmit={handleSend} className="p-3 border-t border-slate-100 bg-white flex items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          disabled={!isLive || !currentProfile || sending}
          onClick={openMentionPickerManually}
          title="Tag a member (@)"
          aria-label="Tag a member"
          className="min-w-[38px] min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 disabled:opacity-40 transition-colors flex items-center justify-center cursor-pointer shrink-0"
        >
          <AtSign size={15} />
        </button>

        <input
          ref={inputRef}
          type="text"
          disabled={!isLive || !currentProfile || sending}
          placeholder={
            isLive
              ? replyingTo
                ? 'Write a reply (use @ to tag)...'
                : 'Share an Amen, prayer, or @tag someone...'
              : isEnded
                ? 'Broadcast ended — chat is closed'
                : 'Chat opens when the broadcast goes live'
          }
          className="flex-1 min-w-0 min-h-[40px] px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all disabled:opacity-60"
          value={newText}
          onChange={e => handleInputChange(e.target.value, e.target.selectionStart)}
        />

        <button
          type="submit"
          disabled={!isLive || !currentProfile || !newText.trim() || sending}
          aria-label="Send chat message"
          className="min-w-[44px] min-h-[40px] px-3.5 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 disabled:opacity-40 transition-colors flex items-center justify-center cursor-pointer shrink-0"
        >
          <Send size={14} />
        </button>
      </form>
    </div>
  );
};
