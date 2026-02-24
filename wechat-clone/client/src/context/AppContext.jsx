import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { io } from 'socket.io-client';

const SocketContext = createContext(null);
const UserContext = createContext(null);

const SERVER_URL = 'http://localhost:3000';

export function AppProvider({ children }) {
  const [socket, setSocket] = useState(null);
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('wechat_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [contacts, setContacts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [messages, setMessages] = useState(new Map());
  const [groupMessages, setGroupMessages] = useState(new Map());
  const [unreadCounts, setUnreadCounts] = useState(new Map());
  const [muteMessage, setMuteMessage] = useState(null);

  // 初始化 Socket 连接
  useEffect(() => {
    if (user) {
      const newSocket = io(SERVER_URL);
      setSocket(newSocket);

      newSocket.emit('login', user.id);

      // 监听私聊消息
      newSocket.on('privateMessage', (message) => {
        setMessages(prev => {
          const newMessages = new Map(prev);
          const key = message.from === user.id ? message.to : message.from;
          const chatMessages = newMessages.get(key) || [];
          newMessages.set(key, [...chatMessages, message]);
          return newMessages;
        });
      });

      // 监听群聊消息
      newSocket.on('groupMessage', (message) => {
        setGroupMessages(prev => {
          const newMessages = new Map(prev);
          const chatMessages = newMessages.get(message.groupId) || [];
          newMessages.set(message.groupId, [...chatMessages, message]);
          return newMessages;
        });
      });

      // 监听用户上线
      newSocket.on('userOnline', ({ userId, user: onlineUser }) => {
        setContacts(prev => prev.map(c => 
          c.id === userId ? { ...c, status: 'online' } : c
        ));
      });

      // 监听用户下线
      newSocket.on('userOffline', ({ userId }) => {
        setContacts(prev => prev.map(c => 
          c.id === userId ? { ...c, status: 'offline' } : c
        ));
      });

      // 监听未读消息更新
      newSocket.on('unreadUpdate', ({ chatId, count }) => {
        setUnreadCounts(prev => {
          const newCounts = new Map(prev);
          newCounts.set(chatId, count);
          return newCounts;
        });
      });

      // 监听群名修改
      newSocket.on('groupNameChanged', ({ groupId, name }) => {
        setGroups(prev => prev.map(g => 
          g.id === groupId ? { ...g, name } : g
        ));
      });

      // 监听被踢出群聊
      newSocket.on('kickedFromGroup', ({ groupId }) => {
        setGroups(prev => prev.filter(g => g.id !== groupId));
      });

      // 监听群聊解散
      newSocket.on('groupDissolved', ({ groupId }) => {
        setGroups(prev => prev.filter(g => g.id !== groupId));
      });

      // 监听被禁言
      newSocket.on('muted', ({ groupId, muted, message }) => {
        if (message) {
          setMuteMessage({ message, groupId });
          // 2秒后自动清除
          setTimeout(() => {
            setMuteMessage(null);
          }, 2000);
        }
      });

      // 监听被邀请加入群聊
      newSocket.on('invitedToGroup', ({ groupId, groupName }) => {
        loadContacts();
      });

      // 监听成员邀请权限变更
      newSocket.on('memberInvitePermissionChanged', ({ groupId, canInvite }) => {
        // 权限变更通知，可以在这里处理
        console.log(`群 ${groupId} 邀请权限已变更为: ${canInvite}`);
      });

      return () => {
        newSocket.disconnect();
      };
    }
  }, [user?.id]);

  // 发送私聊消息
  const sendPrivateMessage = useCallback((to, content, type = 'text') => {
    if (socket && user) {
      socket.emit('privateMessage', {
        from: user.id,
        to,
        content,
        type
      });
    }
  }, [socket, user]);

  // 发送群聊消息
  const sendGroupMessage = useCallback((groupId, content, type = 'text') => {
    if (socket && user) {
      socket.emit('groupMessage', {
        from: user.id,
        groupId,
        content,
        type
      });
    }
  }, [socket, user]);

  // 发送正在输入状态
  const sendTyping = useCallback((to, isTyping) => {
    if (socket) {
      socket.emit('typing', { from: user.id, to, isTyping });
    }
  }, [socket, user]);

  // 发送群组正在输入状态
  const sendGroupTyping = useCallback((groupId, isTyping) => {
    if (socket) {
      socket.emit('groupTyping', { from: user.id, groupId, isTyping });
    }
  }, [socket, user]);

  // 登录
  const login = async (username, password) => {
    const res = await fetch(`${SERVER_URL}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (data.success) {
      setUser(data.user);
      localStorage.setItem('wechat_user', JSON.stringify(data.user));
    }
    return data;
  };

  // 注册
  const register = async (userData) => {
    const res = await fetch(`${SERVER_URL}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData)
    });
    const data = await res.json();
    if (data.success) {
      setUser(data.user);
      localStorage.setItem('wechat_user', JSON.stringify(data.user));
    }
    return data;
  };

  // 登出
  const logout = () => {
    setUser(null);
    localStorage.removeItem('wechat_user');
    if (socket) {
      socket.disconnect();
    }
  };

  // 加载联系人
  const loadContacts = async () => {
    if (user) {
      const res = await fetch(`${SERVER_URL}/api/contacts/${user.id}`);
      const data = await res.json();
      setContacts(data.contacts);
      setGroups(data.groups);
    }
  };

  // 加载聊天记录
  const loadMessages = async (targetId) => {
    const res = await fetch(`${SERVER_URL}/api/messages/${user.id}/${targetId}`);
    const data = await res.json();
    setMessages(prev => {
      const newMessages = new Map(prev);
      newMessages.set(targetId, data.messages);
      return newMessages;
    });
  };

  // 加载群聊记录
  const loadGroupMessages = async (groupId) => {
    const res = await fetch(`${SERVER_URL}/api/group-messages/${groupId}`);
    const data = await res.json();
    setGroupMessages(prev => {
      const newMessages = new Map(prev);
      newMessages.set(groupId, data.messages);
      return newMessages;
    });
  };

  // 搜索用户
  const searchUsers = async (keyword) => {
    const res = await fetch(`${SERVER_URL}/api/search-users/${user.id}?keyword=${encodeURIComponent(keyword)}`);
    return await res.json();
  };

  // 添加好友
  const addFriend = async (friendId) => {
    const res = await fetch(`${SERVER_URL}/api/add-friend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, friendId })
    });
    const data = await res.json();
    if (data.success) {
      loadContacts();
    }
    return data;
  };

  // 删除好友
  const removeFriend = async (friendId) => {
    const res = await fetch(`${SERVER_URL}/api/remove-friend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, friendId })
    });
    const data = await res.json();
    if (data.success) {
      loadContacts();
    }
    return data;
  };

  // 搜索群组
  const searchGroups = async (keyword) => {
    const res = await fetch(`${SERVER_URL}/api/search-groups?keyword=${encodeURIComponent(keyword)}`);
    return await res.json();
  };

  // 创建群组
  const createGroup = async (groupData) => {
    const res = await fetch(`${SERVER_URL}/api/create-group`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, ...groupData })
    });
    const data = await res.json();
    if (data.success) {
      loadContacts();
    }
    return data;
  };

  // 加入群组
  const joinGroup = async (groupId) => {
    const res = await fetch(`${SERVER_URL}/api/join-group`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, groupId })
    });
    const data = await res.json();
    if (data.success) {
      loadContacts();
      if (socket) {
        socket.emit('joinGroup', groupId);
      }
    }
    return data;
  };

  // 退出群组
  const leaveGroup = async (groupId) => {
    const res = await fetch(`${SERVER_URL}/api/leave-group`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, groupId })
    });
    const data = await res.json();
    if (data.success) {
      loadContacts();
    }
    return data;
  };

  // 修改昵称
  const updateNickname = async (nickname) => {
    const res = await fetch(`${SERVER_URL}/api/update-nickname`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, nickname })
    });
    const data = await res.json();
    if (data.success) {
      setUser(data.user);
      localStorage.setItem('wechat_user', JSON.stringify(data.user));
    }
    return data;
  };

  // 修改好友备注
  const updateRemark = async (friendId, remark) => {
    const res = await fetch(`${SERVER_URL}/api/update-remark`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, friendId, remark })
    });
    const data = await res.json();
    if (data.success) {
      loadContacts();
    }
    return data;
  };

  // 修改群名称
  const updateGroupName = async (groupId, name) => {
    const res = await fetch(`${SERVER_URL}/api/update-group-name`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, groupId, name })
    });
    const data = await res.json();
    if (data.success) {
      loadContacts();
    }
    return data;
  };

  // 清除未读消息
  const clearUnread = async (chatId) => {
    setUnreadCounts(prev => {
      const newCounts = new Map(prev);
      newCounts.delete(chatId);
      return newCounts;
    });
    await fetch(`${SERVER_URL}/api/clear-unread`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, chatId })
    });
  };

  // 获取群组详情（包括成员）
  const getGroupDetails = async (groupId) => {
    const res = await fetch(`${SERVER_URL}/api/group/${groupId}`);
    return await res.json();
  };

  // 邀请好友加入群聊
  const inviteToGroup = async (groupId, inviteUserId) => {
    const res = await fetch(`${SERVER_URL}/api/invite-to-group`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, groupId, inviteUserId })
    });
    return await res.json();
  };

  // 群主：禁言用户
  const muteUser = async (groupId, muteUserId, mute) => {
    const res = await fetch(`${SERVER_URL}/api/mute-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, groupId, muteUserId, mute })
    });
    return await res.json();
  };

  // 群主：踢出用户
  const kickUser = async (groupId, kickUserId) => {
    const res = await fetch(`${SERVER_URL}/api/kick-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, groupId, kickUserId })
    });
    return await res.json();
  };

  // 群主：解散群聊
  const dissolveGroup = async (groupId) => {
    const res = await fetch(`${SERVER_URL}/api/dissolve-group`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, groupId })
    });
    return await res.json();
  };

  // 群主：设置单个成员的邀请权限
  const setMemberInvite = async (groupId, memberId, canInvite) => {
    const res = await fetch(`${SERVER_URL}/api/set-member-invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, groupId, memberId, canInvite })
    });
    return await res.json();
  };

  // 群主：设置是否允许成员添加其他成员为好友
  const setMemberAddFriend = async (groupId, allow) => {
    const res = await fetch(`${SERVER_URL}/api/set-member-add-friend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, groupId, allow })
    });
    return await res.json();
  };

  // 添加群成员为好友
  const addGroupMemberFriend = async (groupId, friendId) => {
    const res = await fetch(`${SERVER_URL}/api/add-group-member-friend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, groupId, friendId })
    });
    return await res.json();
  };

  return (
    <SocketContext.Provider value={{ socket, sendPrivateMessage, sendGroupMessage, sendTyping, sendGroupTyping }}>
      <UserContext.Provider value={{
        user, setUser, login, register, logout,
        contacts, groups, messages, groupMessages, unreadCounts,
        loadContacts, loadMessages, loadGroupMessages,
        // 搜索与好友
        searchUsers, addFriend, removeFriend,
        // 群组功能
        searchGroups, createGroup, joinGroup, leaveGroup,
        // 个人设置
        updateNickname, updateRemark, updateGroupName, clearUnread,
        // 群组管理
        getGroupDetails, inviteToGroup, muteUser, kickUser, dissolveGroup, setMemberInvite,
        setMemberAddFriend, addGroupMemberFriend,
        // 禁言提示
        muteMessage
      }}>
        {children}
      </UserContext.Provider>
    </SocketContext.Provider>
  );
}

export const useSocket = () => useContext(SocketContext);
export const useUser = () => useContext(UserContext);
