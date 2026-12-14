
// Import React hooks for state management and lifecycle management
import React, { useState, useEffect, useRef } from 'react';
// Import Socket.IO for real-time chat functionality
import { io, Socket } from 'socket.io-client';
// Import UI components from shadcn/ui library
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
// Import shadcn Button component for interactive elements
import { Button } from '../../components/ui/button';
// Import shadcn Input component for text input fields
import { Input } from '../../components/ui/input';
// Import custom authentication hook to get logged-in user data
import { useAuth } from '../../hooks/useAuth';
// Import Lucide React icons for UI elements
import { ChevronLeft, ChevronRight, User as UserIcon, Palette, Type, Loader2 } from 'lucide-react';
// Import Popover component for context menus
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
// Import user profile modal component
import MainUhubFeatureV001ForUserProfileModal from '../profile/MainUhubFeatureV001ForUserProfileModal';
import PersonActions from '../friends/PersonActions';
import { BLOCKS_CHANGED_EVENT } from '../friends/friends-api';

// Define the interface for component props passed from parent
interface MainUhubFeatureV001ForChatModalProps {
  // Controls if modal is visible (true) or hidden (false)
  isOpen: boolean;
  // Callback function to close the modal
  onClose: () => void;
  // Name of the page/chatroom (e.g., "SisterUnion001NewEngland")
  pageName: string;
  // CSS gradient background color for the chat modal
  backgroundColor: string;
  // Modal number (1-24) that identifies which Sister Union chatroom
  modalNumber: number;
}

interface Message {
  id: number;
  content: string;
  username: string;
  is_anonymous: boolean;
  timestamp: string;
}

interface User {
  username: string;
}

interface ArchivedBatch {
  messages: Message[];
  hasMore: boolean;
  offset: number;
  archivedAt: string;
}

const backgroundGradients = [
  'linear-gradient(to right, #232526, #414345)', 'linear-gradient(to right, #434343, #000000)',
  'linear-gradient(to right, #141e30, #243b55)', 'linear-gradient(to right, #3a6186, #89253e)',
  'linear-gradient(to right, #283048, #859398)', 'linear-gradient(to right, #0f2027, #203a43, #2c5364)',
  'linear-gradient(to right, #2c3e50, #4ca1af)', 'linear-gradient(to right, #1e130c, #9a8478)',
  'linear-gradient(to right, #16222a, #3a6073)', 'linear-gradient(to right, #360033, #0b8793)',
  'linear-gradient(to right, #333333, #dd1818)', 'linear-gradient(to right, #1a2a6c, #b21f1f, #fdbb2d)',
  'linear-gradient(to right, #000000, #53346d)', 'linear-gradient(to right, #41295a, #2f0743)',
  'linear-gradient(to right, #1d2b64, #f8cdda)', 'linear-gradient(to right, #061161, #780206)',
  'linear-gradient(to right, #000428, #004e92)', 'linear-gradient(to right, #134e5e, #71b280)',
  'linear-gradient(to right, #2b5876, #4e4376)', 'linear-gradient(to right, #141e30, #243b55)',
  'linear-gradient(to right, #355c7d, #6c5b7b, #c06c84)', 'linear-gradient(to right, #20002c, #cbb4d4)',
  'linear-gradient(to right, #3c3b3f, #605c3c)', 'linear-gradient(to right, #3e5151, #decba4)',
  'linear-gradient(to right, #1c2331, #2a3a4f)', 'linear-gradient(to right, #283c86, #45a247)',
  'linear-gradient(to right, #000000, #434343)', 'linear-gradient(to right, #373b44, #4286f4)',
  'linear-gradient(to right, #414d0b, #727a17)', 'linear-gradient(to right, #2c3e50, #fd746c)',
];

const fontColors = ['#FFFFFF', '#E0E0E0', '#F5F5F5', '#B0BEC5', '#CFD8DC', '#ECEFF1', '#FFD180', '#C8E6C9', '#B3E5FC', '#D1C4E9'];

// Quest 59: the last messages of each room seen in this visit, so reopening a chat shows them at once (memory only).
const recentRoomMessages = new Map<string, { messages: Message[]; hasMore: boolean }>();
const rememberRoomMessages = (room: string, messages: Message[], hasMore: boolean) => {
  recentRoomMessages.set(room, { messages: messages.slice(-50), hasMore: hasMore || messages.length > 50 });
};

const MainUhubFeatureV001ForChatModal: React.FC<MainUhubFeatureV001ForChatModalProps> = (
   {
    isOpen,
    onClose,
    pageName,
    backgroundColor,
    modalNumber,
  }
) => {
const [activeTab, setActiveTab] = useState(0);
const [password, setPassword] = useState('');
const [isUnlocked, setIsUnlocked] = useState(false);
const [messages, setMessages] = useState<Message[]>([]);
const [isLoadingMessages, setIsLoadingMessages] = useState(true);
const [isLoadingUsers, setIsLoadingUsers] = useState(true);
const [archivedMessages, setArchivedMessages] = useState<Message[]>([]);
const [showArchive, setShowArchive] = useState(false);
const [archiveOffset, setArchiveOffset] = useState(0);
const [hasMoreArchives, setHasMoreArchives] = useState(false);
const [isLoadingArchive, setIsLoadingArchive] = useState(false);
const [hasMoreMessages, setHasMoreMessages] = useState(false);
const [isLoadingPreviousMessages, setIsLoadingPreviousMessages] = useState(false);
const [newMessage, setNewMessage] = useState('');
const [chatNotice, setChatNotice] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [modalOptionPage, setModalOptionPage] = useState(0);
  const [currentBg, setCurrentBg] = useState(backgroundColor);
  const [currentFontColor, setCurrentFontColor] = useState('#FFFFFF');
  const [viewedUser, setViewedUser] = useState<any>(null);
  const [isProfileViewOpen, setProfileViewOpen] = useState(false);
  const [chatWidth, setChatWidth] = useState(70);
  const [isDraggingDivider, setIsDraggingDivider] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const { user } = useAuth();
  // 13.044: messages from people this member blocked are hidden (names from /api/friends/blocked; refreshed after a block).
  const [blockedNames, setBlockedNames] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!user || !isOpen) { setBlockedNames(new Set()); return; }
    const load = () => fetch('/api/friends/blocked', { credentials: 'include' }).then(r => (r.ok ? r.json() : []))
      .then((list: { username: string }[]) => setBlockedNames(new Set(list.map(b => b.username)))).catch(() => {});
    void load();
    window.addEventListener(BLOCKS_CHANGED_EVENT, load);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, load);
  }, [user, isOpen]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

 const correctPassword = 'uminion';
 const roomName = `${pageName}-chatroom-${activeTab + 1}`;

 const restrictedTabs = [1, 3, 4, 5, 6];

 useEffect(() => {
     setCurrentBg(backgroundColor);
   }, [backgroundColor]);

  // Quest 59 (2026-12-12): chat messages appear fast when a chat is opened.
  // ~~Before: every open/tab switch waited for /api/auth/me, then opened a brand-new connection, then joined.~~ (out of date)
  // Now: ONE connection per open chat window (no auth wait; the login cookie travels with it), rooms are switched on that
  // connection, each room's last messages are remembered so reopening shows them at once, and an empty room stops the spinner.
  const roomRef = useRef(roomName);
  roomRef.current = roomName;

  useEffect(() => {
    if (!isOpen) return;
    // Old version (out of date, Quest 59): const authResponse = await fetch('/api/auth/me', ...) ran before connecting, only for a log line.
    const socket = io(
      process.env.NODE_ENV === 'production'
        ? window.location.origin
        : 'http://localhost:3001',
      {
        withCredentials: true,  // This sends cookies automatically
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        reconnectionAttempts: 5,
        // Quest 42 (2026-12-12): start with polling, then upgrade to a live WebSocket when the server path allows it
        transports: ['polling', 'websocket'], // (was polling-only in production, which kept a request open all the time)
        // upgrade: process.env.NODE_ENV !== 'production', (out of date, 2026-12-12: this switched the WebSocket upgrade OFF in every real build, so chat stayed on polling; Quest 42)
      }
    );
    socketRef.current = socket;

    // Joins the room on screen; also runs again after a reconnect.
    socket.on('connect', () => {
      console.log('[CHAT] Connected to socket server');
      socket.emit('joinRoom', roomRef.current);
    });

    socket.on('loadMessages', (payload: Message[] | { room?: string; messages: Message[]; hasMore: boolean }) => {
      const room = !Array.isArray(payload) && payload.room ? payload.room : roomRef.current;
      if (room !== roomRef.current) return; // an answer for a room we already left
      const loadedMessages = Array.isArray(payload) ? payload : payload.messages;
      const hasMore = !Array.isArray(payload) && payload.hasMore;
      rememberRoomMessages(room, loadedMessages, hasMore);
      setMessages(loadedMessages);
      setIsLoadingMessages(false); // also when the room has no messages yet today (Quest 59; the spinner used to stay forever)
      setHasMoreMessages(hasMore);
    });

          socket.on('loadedPreviousMessages', (payload: { messages: Message[]; hasMore: boolean }) => {
            setMessages((current) => [...payload.messages, ...current]);
            setHasMoreMessages(payload.hasMore);
            setIsLoadingPreviousMessages(false);
          });

          socket.on('receiveMessage', (message: Message) => {
  setMessages((prevMessages) => [...prevMessages, message]);
  rememberRoomMessages(roomRef.current, (recentRoomMessages.get(roomRef.current)?.messages || []).concat(message), recentRoomMessages.get(roomRef.current)?.hasMore ?? false);
  setIsLoadingMessages(false);
  
  // Emit event to parent that chatroom has new messages
  // This will be caught by the parent profile modal
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('chatroomNewMessage', {
      detail: { chatroomNumber: modalNumber }
    }));
  }
});

socket.on('updateUserList', (userList: User[]) => {
  setUsers(userList);
  if (userList.length > 0) setIsLoadingUsers(false);
});

socket.on('messagesCleared', () => {
  recentRoomMessages.delete(roomRef.current);
  setMessages([]);
  setShowArchive(false);
  setArchiveOffset(0);
  console.log('[CHAT] Messages cleared at midnight');
});

socket.on('loadedArchivedMessages', (batch: ArchivedBatch) => {
  setArchivedMessages(batch.messages);
  setHasMoreArchives(batch.hasMore);
  setArchiveOffset(batch.offset);
  setIsLoadingArchive(false);
});

socket.on('error', (error: any) => {
  console.error('[CHAT] Socket error:', error);
  // 13.044: the server now refuses some things (logged-in-only rooms for guests, too-long messages, talking bans): say why.
  if (error?.message) setChatNotice(String(error.message));
});

// LISTEN FOR UNREAD NOTIFICATIONS (so other users see the green circle)
socket.on('chatroomUnreadNotification', (notification: { room: string; hasUnread: boolean }) => {
  console.log('[CHAT] Received unread notification for room:', notification.room);
  // This event is listened to by the parent profile modal, not used here
});

          

    return () => {
      socket.emit('leaveRoom', roomRef.current);
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [isOpen]);

  // Switching rooms (tabs) reuses the open connection. Remembered messages show at once; the fresh ones replace them.
  useEffect(() => {
    if (!isOpen) return;
    const remembered = recentRoomMessages.get(roomName);
    if (remembered) {
      setMessages(remembered.messages);
      setHasMoreMessages(remembered.hasMore);
      setIsLoadingMessages(false);
    } else {
      setIsLoadingMessages(true);
    }
    setIsLoadingUsers(true);
    const socket = socketRef.current;
    if (socket?.connected) socket.emit('joinRoom', roomName);
    return () => {
      if (socketRef.current?.connected) socketRef.current.emit('leaveRoom', roomName);
    };
  }, [isOpen, roomName]);

 useEffect(() => {
   messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
 }, [messages]);

 const handleTabClick = (index: number) => {
   if (restrictedTabs.includes(index) && !user) {
     alert('You must be logged in to access this chatroom.');
     return;
   }
   // Quest 59: leaving/joining and the loading state are handled by the room effect (remembered messages show at once).
   const nextRoom = `${pageName}-chatroom-${index + 1}`;
   setActiveTab(index);
   setMessages(recentRoomMessages.get(nextRoom)?.messages || []);
   setIsLoadingMessages(!recentRoomMessages.has(nextRoom)); // no "No messages yet" flash before the new room answers
   setUsers([]);
   setPassword('');
   if (index !== 2) {
     setIsUnlocked(false);
   }
 };

 const handlePasswordSubmit = () => {
   if (password === correctPassword) {
     setIsUnlocked(true);
   } else {
     alert('Incorrect password');
   }
   setPassword('');
 };

 const handleSendMessage = () => {
   if (newMessage.trim() && socketRef.current) {
     socketRef.current.emit('sendMessage', {
       room: roomName,
       content: newMessage,
       isAnonymous,
     });
     setNewMessage('');
   }
 };

 const modalOptions = Array.from({ length: 25 }, (_, i) => {
   if (i + 1 === 2) return "Post Anonymously?";
   return `Modal${String(modalNumber).padStart(3, '0')}Option${String(i + 1).padStart(3, '0')}`;
 });

 const visibleOptions = modalOptions.slice(modalOptionPage * 7, modalOptionPage * 7 + 7);

 const handleModalOptionClick = (option: string) => {
   if (option === "Post Anonymously?") {
     if (!user) {
       alert("You must be logged in to choose to post anonymously.");
       return;
     }
     setIsAnonymous(prev => !prev);
   }
 };

 const isChatDisabled = (activeTab === 2 && !isUnlocked) || (restrictedTabs.includes(activeTab) && !user);

const getChatroomDescription = (tabIndex: number): { title: string; access: string } | null => {
  // For Hub #10, only show descriptions for chatrooms 1-3 (indices 0-2)
  if (modalNumber === 10 && tabIndex > 2) {
    return null;
  }
  
  const descriptions: Record<number, { title: string; access: string }> = {
    0: { title: 'CH 1', access: 'All Topics & All Welcome (Logged-in & not-Logged-in)' },
    1: { title: 'CH 2', access: 'All Topics & Only Logged-in Users Welcome' },
    2: { title: 'CH 3', access: 'Only That \"Sister Union\"\\s Members allowed in (Password protected)' },
    3: { title: 'CH 4', access: 'All Topics & Only Logged-in Users Welcome' },
    4: { title: 'CH 5', access: 'All Topics & Only Logged-in Users Welcome' },
    5: { title: 'CH 6', access: 'All Topics & Only Logged-in Users Welcome' },
    6: { title: 'CH 7', access: 'Event Info/Updates & Where to go to Vote (on how the Union should move forward (Coming Soon))' },
  };
  return descriptions[tabIndex] || { title: `CH ${tabIndex + 1}`, access: 'Standard chatroom' };
};

const getChatTabs = () => {
  let tabs = [...Array(7)].map((_, i) => ({
    label: `Chatroom ${i + 1}`,
    isProtected: i === 2,
    isLoginRequired: restrictedTabs.includes(i),
  }));

  if (modalNumber === 10) {
    tabs = tabs.slice(0, 3);
    tabs.push({ label: '+ User Created Chatrooms:>', isProtected: false, isLoginRequired: true });
  }
  return tabs;
};

 const changeBackgroundColor = () => {
   const randomIndex = Math.floor(Math.random() * backgroundGradients.length);
   setCurrentBg(backgroundGradients[randomIndex]);
 };

 const changeFontColor = () => {
   const randomIndex = Math.floor(Math.random() * fontColors.length);
   setCurrentFontColor(fontColors[randomIndex]);
 };

const handleViewProfile = (username: string) => {
  // Don't open profile for anonymous users
  if (username.startsWith('Anonymous')) {
    return; // Anonymous users don't have profiles
  }
  
  // For logged-in users, we need to fetch their user ID from the backend
  // Since we only have username from the chatroom, fetch user data
  fetch(`/api/users/by-username/${encodeURIComponent(username)}`, {
    credentials: 'include',
  })
    .then(res => {
      if (!res.ok) {
        console.error(`[CHAT] User ${username} not found`);
        alert(`Could not find user profile for ${username}`);
        return null;
      }
      return res.json();
    })
    .then(userData => {
      if (userData) {
        setViewedUser({
          id: userData.id,
          username: userData.username,
          profile_image_url: userData.profile_image_url,
          cover_photo_url: userData.cover_photo_url || null,
        });
        setProfileViewOpen(true);
        console.log(`[CHAT] Opening profile for user: ${username} (ID: ${userData.id})`);
      }
    })
    .catch(error => {
      console.error('[CHAT] Error fetching user data:', error);
      alert(`Error loading profile for ${username}`);
    });
};

  const handleDividerMouseDown = () => {
    setIsDraggingDivider(true);
  };

  const handleArchiveClick = () => {
    if (showArchive) {
      // User is closing archive
      setShowArchive(false);
      setArchivedMessages([]);
      setArchiveOffset(0);
    } else {
      // User is opening archive
      loadMoreArchives(0);
    }
  };

  const loadMoreArchives = (offset: number) => {
    setIsLoadingArchive(true);
    if (socketRef.current) {
      socketRef.current.emit('loadArchivedMessages', {
        room: roomName,
        offset: offset,
      });
    }
  };

  const loadPreviousMessages = () => {
    if (!socketRef.current || !messages.length) return;
    setIsLoadingPreviousMessages(true);
    socketRef.current.emit('loadPreviousMessages', { room: roomName, beforeId: messages[0].id });
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingDivider) return;
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const newChat = ((e.clientX - rect.left) / rect.width) * 100;
      if (newChat > 30 && newChat < 85) {
        setChatWidth(newChat);
      }
    };

    const handleMouseUp = () => {
      setIsDraggingDivider(false);
    };

    if (isDraggingDivider) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingDivider]);

 const isMobile = window.innerWidth < 768;







// Format timestamp to readable date and time
const formatMessageTime = (isoString: string): string => {
  try {
    const date = new Date(isoString);
    const options: Intl.DateTimeFormatOptions = {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    };
    return date.toLocaleDateString('en-US', options);
  } catch (error) {
    console.error('Error formatting timestamp:', error);
    return 'Invalid date';
  }
};









  

  return (
    <>
       <Dialog open={isOpen} onOpenChange={onClose}>
          <DialogContent
            className={`${isMobile ? 'w-[95vw] h-[85vh]' : 'w-[95vw] h-[85vh]'} flex flex-col p-0 text-white`}
            style={{ background: currentBg }}
          >
          <DialogHeader className="p-4 border-b border-white/20 flex-row justify-between items-center flex-shrink-0">
            <DialogTitle style={{ color: currentFontColor }}>{pageName} Chat</DialogTitle>
            <div className="flex gap-2">
              <Button variant="ghost" size="icon" onClick={changeFontColor}><Type className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" onClick={changeBackgroundColor}><Palette className="h-4 w-4" /></Button>
            </div>
          </DialogHeader>
          <div className="flex-grow flex flex-col overflow-hidden">
            <div className="overflow-x-auto flex border-b border-white/20 flex-shrink-0">
              {getChatTabs().map((tab, i) => (
                <Button
                  key={i}
                  variant={activeTab === i ? 'secondary' : 'ghost'}
                  className="rounded-none text-white flex-shrink-0"
                  onClick={() => handleTabClick(i)}
                  disabled={tab.isLoginRequired && !user}
                >
                  {tab.label} {tab.isProtected ? ' (P)' : ''}
                </Button>
              ))}
            </div>

            <div className="flex-grow flex overflow-hidden" ref={containerRef}>
              <div className="overflow-y-auto p-4" style={{ width: `${chatWidth}%`, color: currentFontColor }}>
                {isChatDisabled ? (
  <div className="flex flex-col items-center justify-center h-full">
    {activeTab === 2 && !isUnlocked ? (
      <>
        <h3 className="text-lg font-semibold mb-4">This chatroom is password protected.</h3>
        <div className="flex gap-2">
          <Input type="password" placeholder="Enter password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button onClick={handlePasswordSubmit}>Enter</Button>
        </div>
      </>
    ) : (
      <h3 className="text-lg font-semibold mb-4">You must be logged in to access this chatroom.</h3>
    )}
  </div>
) : (
  <div className="space-y-4 flex flex-col">
    {showArchive && (
      <>
        <Button 
          className="bg-cyan-500 hover:bg-cyan-600 text-white w-full mb-4"
          onClick={() => loadMoreArchives(archiveOffset)}
          disabled={isLoadingArchive}
        >
          {isLoadingArchive ? 'Loading...' : 'Archive'}
        </Button>
        {archivedMessages.map((msg) => (
          <div key={msg.id}>
            <div className="flex items-baseline gap-2 mb-2">
              <Popover>
                <PopoverTrigger asChild>
                  <span className="font-bold cursor-pointer hover:underline text-xs" style={{ color: msg.is_anonymous ? '#fb923c' : currentFontColor }}>
                    {msg.username}
                  </span>
                </PopoverTrigger>
                <PopoverContent className="w-56">
                  {/* 13.044: archived messages: the person's buttons (no "report this message": the archive is a copy) */}
                  <PersonActions username={msg.username} onViewProfile={() => handleViewProfile(msg.username)} onOpenedMessages={onClose} />
                </PopoverContent>
              </Popover>
              <span className="text-xs text-gray-400">-</span>
              <span className="text-xs text-gray-400">{formatMessageTime(msg.timestamp)}</span>
            </div>
            <span className={msg.is_anonymous ? 'text-orange-400 text-sm' : 'text-sm'}>{msg.content}</span>
          </div>
        ))}
        {!showArchive && (
          <Button 
            className="bg-cyan-500 hover:bg-cyan-600 text-white w-full mt-4"
            onClick={handleArchiveClick}
          >
            Back to Chat
          </Button>
        )}
      </>
    )}
    {!showArchive && (
  <>
    {/* Quest 59: skeleton rows instead of a spinner; an empty room says so instead of loading forever. */}
    {isLoadingMessages && <div role="status" aria-label="Loading chat messages" className="space-y-3 py-2">
      {[0, 1, 2, 3].map(row => <div key={row} className="flex items-center gap-2"><span className="uhub-skeleton h-4 w-20 rounded" /><span className="uhub-skeleton h-4 flex-1 rounded" /></div>)}
    </div>}
    {!isLoadingMessages && messages.length === 0 && <div className="py-4 text-center text-sm text-white/55">No messages yet today. Say hi!</div>}
    {hasMoreMessages && <Button className="mb-2 w-full bg-white/5 text-white/55 hover:bg-white/10 hover:text-white" onClick={loadPreviousMessages} disabled={isLoadingPreviousMessages}>{isLoadingPreviousMessages ? 'Loading...' : 'View More?'}</Button>}
        {messages.filter(msg => !blockedNames.has(msg.username)).map((msg) => (
  <div key={msg.id}>
    <div className="flex items-baseline gap-2 mb-2">
      <Popover>
        <PopoverTrigger asChild>
          <span className="font-bold cursor-pointer hover:underline" style={{ color: msg.is_anonymous ? '#fb923c' : currentFontColor }}>
            {msg.username}
          </span>
        </PopoverTrigger>
        <PopoverContent className="w-56">
          {/* 13.044: ~~these buttons did nothing~~ (out of date). Add Friend / Direct Message / Block / Report now work; Report sends this message. */}
          <PersonActions username={msg.username} onViewProfile={() => handleViewProfile(msg.username)} onOpenedMessages={onClose}
            report={{ context: 'chat', messageId: msg.id, what: `${msg.username}: ${msg.content}` }} />
        </PopoverContent>
      </Popover>
      <span className="text-xs text-gray-400">-</span>
      <span className="text-xs text-gray-400">{formatMessageTime(msg.timestamp)}</span>
    </div>
    <span className={msg.is_anonymous ? 'text-orange-400' : ''}>{msg.content}</span>
  </div>
))}
                    <div ref={messagesEndRef} />
            </>
          )}
        </div>
      )}
              </div>

              <div
                className="w-1 bg-white/30 hover:bg-white/50 cursor-col-resize flex-shrink-0 transition-colors"
                onMouseDown={handleDividerMouseDown}
              />

<div className="overflow-y-auto p-4 border-l border-white/20 flex-shrink-0" style={{ width: `${100 - chatWidth}%`, color: currentFontColor }}>
  {getChatroomDescription(activeTab) && (
    <div className="mb-6 pb-4 border-b border-white/20">
      <h2 className="font-bold text-sm mb-2">{getChatroomDescription(activeTab)!.title}</h2>
      <p className="text-xs text-gray-300 leading-relaxed">{getChatroomDescription(activeTab)!.access}</p>
    </div>
  )}
  
  <h3 className="font-bold mb-4 flex items-center gap-2">
    <UserIcon className="h-4 w-4" />
    Users Online
    {/* TO UNHIDE USER COUNT: Change the next line from "display: none" to "display: inline" */}
    <span style={{ display: 'none' }}>({users.length})</span>
  </h3>
  <div className="space-y-2">
    {isLoadingUsers && <div role="status" aria-label="Loading usernames" className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin" /></div>}
    {users.map((u, i) => (
      <div key={i} className="text-sm hover:bg-white/10 p-2 rounded cursor-pointer transition-colors" onClick={() => handleViewProfile(u.username)}>
        {u.username}
      </div>
    ))}
  </div>
</div>
            </div>

            <div className="p-4 border-t border-white/20 flex flex-col gap-2 flex-shrink-0">
              {chatNotice && <p role="alert" className="text-xs text-orange-300" onClick={() => setChatNotice('')}>{chatNotice}</p>}
              <div className="flex gap-2">
                <Input placeholder="Type a message..." maxLength={2000} value={newMessage} onChange={(e) => setNewMessage(e.target.value)} disabled={isChatDisabled} onKeyPress={(e) => e.key === 'Enter' && handleSendMessage()} className="text-white" />
                <Button onClick={handleSendMessage} disabled={isChatDisabled}>Send</Button>
              </div>
              <div className="overflow-x-auto flex items-center justify-start gap-2 pb-2">
                <Button size="icon" variant="ghost" onClick={() => setModalOptionPage(p => Math.max(0, p - 1))} disabled={modalOptionPage === 0}><ChevronLeft /></Button>
                {visibleOptions.map((option, i) => (
                  <Button key={i} variant={option === "Post Anonymously?" && isAnonymous ? "secondary" : "outline"} size="sm" onClick={() => handleModalOptionClick(option)} className="flex-shrink-0">{option}</Button>
                ))}
                <Button size="icon" variant="ghost" onClick={() => setModalOptionPage(p => Math.min(Math.ceil(25 / 7) - 1, p + 1))} disabled={modalOptionPage >= Math.floor(24 / 7)}><ChevronRight /></Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {isProfileViewOpen && (
  <MainUhubFeatureV001ForUserProfileModal 
    isOpen={isProfileViewOpen} 
    onClose={() => setProfileViewOpen(false)} 
    user={viewedUser}
    currentUser={user}
    onBadgeZoomOpen={(badge) => {
      console.log('[CHAT] Badge clicked in user profile:', badge);
      // Dispatch custom event to parent to show zoom
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('showBadgeZoom', {
          detail: badge
        }));
      }
    }}
    onProductView={(product) => {
      console.log('[CHAT] Product clicked in user profile:', product);
      // Dispatch custom event to parent to show product modal
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('showProductDetail', {
          detail: product
        }));
      }
    }}
  />
)}
    </>
  );
};

export default MainUhubFeatureV001ForChatModal;
