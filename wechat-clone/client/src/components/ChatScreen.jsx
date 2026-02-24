import { useState, useEffect, useRef } from 'react';
import { useUser, useSocket } from '../context/AppContext';
import AddFriendModal from './AddFriendModal';
import GroupModal from './GroupModal';
import EditModal from './EditModal';
import GroupAdminModal from './GroupAdminModal';
import './ChatScreen.css';

export default function ChatScreen() {
  const { 
    user, logout, contacts, groups, messages, groupMessages, unreadCounts,
    loadContacts, loadMessages, loadGroupMessages, clearUnread,
    removeFriend, leaveGroup, updateNickname, updateRemark, updateGroupName,
    muteMessage
  } = useUser();
  const { sendPrivateMessage, sendGroupMessage, sendTyping, sendGroupTyping, socket } = useSocket();
  
  const [currentChat, setCurrentChat] = useState(null);
  const [inputMessage, setInputMessage] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [activeTab, setActiveTab] = useState('chats');
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [showSidebarMenu, setShowSidebarMenu] = useState(false);
  const [showChatMenu, setShowChatMenu] = useState(false);
  const [editModal, setEditModal] = useState(null);
  const [showGroupAdmin, setShowGroupAdmin] = useState(false);
  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  useEffect(() => {
    loadContacts();
    socket?.on('typing', ({ from, isTyping }) => {
      if (currentChat?.id === from) {
        setIsTyping(isTyping);
      }
    });
    
    return () => {
      socket?.off('typing');
    };
  }, [loadContacts, socket, currentChat?.id]);

  useEffect(() => {
    if (currentChat && !currentChat.isGroup) {
      loadMessages(currentChat.id);
      clearUnread(currentChat.id);
    } else if (currentChat?.isGroup) {
      loadGroupMessages(currentChat.id);
      clearUnread(currentChat.id);
    }
  }, [currentChat, loadMessages, loadGroupMessages, clearUnread]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, groupMessages, currentChat]);

  const handleSendMessage = () => {
    if (!inputMessage.trim() || !currentChat) return;

    if (currentChat.isGroup) {
      sendGroupMessage(currentChat.id, inputMessage.trim());
    } else {
      sendPrivateMessage(currentChat.id, inputMessage.trim());
    }
    
    setInputMessage('');
    handleTyping(false);
  };

  const handleTyping = (typing) => {
    if (currentChat) {
      if (currentChat.isGroup) {
        sendGroupTyping(currentChat.id, typing);
      } else {
        sendTyping(currentChat.id, typing);
      }
    }
  };

  const handleInputChange = (e) => {
    setInputMessage(e.target.value);
    
    if (e.target.value.trim()) {
      handleTyping(true);
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => handleTyping(false), 2000);
    } else {
      handleTyping(false);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const selectChat = (chat) => {
    setCurrentChat(chat);
    setIsTyping(false);
    setShowChatMenu(false);
  };

  const getCurrentMessages = () => {
    if (!currentChat) return [];
    if (currentChat.isGroup) {
      return groupMessages.get(currentChat.id) || [];
    }
    return messages.get(currentChat.id) || [];
  };

  const getLastMessage = (chatId, isGroup) => {
    const msgs = isGroup ? groupMessages.get(chatId) : messages.get(chatId);
    if (!msgs || msgs.length === 0) return '';
    const last = msgs[msgs.length - 1];
    return last.content.length > 20 ? last.content.substring(0, 20) + '...' : last.content;
  };

  const getUnreadCount = (chatId) => {
    return unreadCounts.get(chatId) || 0;
  };

  const formatTime = (timestamp) => {
    const date = new Date(timestamp);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    
    if (isToday) {
      return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
  };

  // 显示名称（优先备注）
  const getDisplayName = (contact) => {
    return contact.remark || contact.nickname;
  };

  // 处理删除好友
  const handleRemoveFriend = async () => {
    if (!currentChat || currentChat.isGroup) return;
    await removeFriend(currentChat.id);
    setCurrentChat(null);
    setShowChatMenu(false);
  };

  // 处理退出群聊
  const handleLeaveGroup = async () => {
    if (!currentChat || !currentChat.isGroup) return;
    await leaveGroup(currentChat.id);
    setCurrentChat(null);
    setShowChatMenu(false);
  };

  // 处理修改备注
  const handleUpdateRemark = async (remark) => {
    if (!currentChat || currentChat.isGroup) return;
    await updateRemark(currentChat.id, remark);
    setEditModal(null);
  };

  // 处理修改群名
  const handleUpdateGroupName = async (name) => {
    if (!currentChat || !currentChat.isGroup) return;
    await updateGroupName(currentChat.id, name);
    setEditModal(null);
  };

  // 处理修改昵称
  const handleUpdateNickname = async (nickname) => {
    await updateNickname(nickname);
    setEditModal(null);
  };

  // 处理群管理弹窗关闭
  const handleGroupAdminClose = (dissolved) => {
    setShowGroupAdmin(false);
    setShowChatMenu(false);
    if (dissolved) {
      setCurrentChat(null);
      loadContacts();
    }
  };

  return (
    <div className="chat-container">
      {/* 侧边栏 */}
      <div className="sidebar">
        {/* 用户信息 */}
        <div className="user-header">
          <div className="user-info" onClick={() => setEditModal({ type: 'nickname', title: '修改昵称', defaultValue: user?.nickname })}>
            <span className="user-avatar">{user?.avatar}</span>
            <div className="user-details">
              <span className="user-nickname">{user?.nickname}</span>
              <span className="user-number">号码: {user?.number}</span>
            </div>
          </div>
          <div className="header-actions">
            <div className="menu-container">
              <button className="menu-trigger" onClick={() => setShowSidebarMenu(!showSidebarMenu)}>
                ···
              </button>
              {showSidebarMenu && (
                <div className="dropdown-menu right-dropdown">
                  <div className="menu-item" onClick={() => { setShowAddFriend(true); setShowSidebarMenu(false); }}>
                    ➕ 添加好友
                  </div>
                  <div className="menu-item" onClick={() => { setShowGroupModal(true); setShowSidebarMenu(false); }}>
                    🆕 创建群聊
                  </div>
                  <div className="menu-item" onClick={() => { setShowGroupModal(true); setShowSidebarMenu(false); }}>
                    🚪 加入群聊
                  </div>
                </div>
              )}
            </div>
            <button className="logout-btn" onClick={logout}>退出</button>
          </div>
        </div>

        {/* 标签栏 */}
        <div className="tab-bar">
          <button 
            className={`tab-btn ${activeTab === 'chats' ? 'active' : ''}`}
            onClick={() => setActiveTab('chats')}
          >
            💬 聊天
          </button>
          <button 
            className={`tab-btn ${activeTab === 'contacts' ? 'active' : ''}`}
            onClick={() => setActiveTab('contacts')}
          >
            👥 联系人
          </button>
        </div>

        {/* 列表 */}
        <div className="chat-list">
          {activeTab === 'chats' && (
            <>
              {/* 群组 */}
              {groups.map(group => {
                const unread = getUnreadCount(group.id);
                return (
                  <div
                    key={group.id}
                    className={`chat-item ${currentChat?.id === group.id && currentChat?.isGroup ? 'active' : ''}`}
                    onClick={() => selectChat({ ...group, isGroup: true })}
                  >
                    <span className="chat-avatar">{group.avatar}</span>
                    <div className="chat-info">
                      <div className="chat-name">{group.name}</div>
                      <div className="chat-number">群号: {group.number}</div>
                      <div className="chat-preview">{getLastMessage(group.id, true) || '暂无消息'}</div>
                    </div>
                    {unread > 0 && (
                      <span className="unread-badge">{unread > 99 ? '99+' : unread}</span>
                    )}
                  </div>
                );
              })}
              {/* 联系人 */}
              {contacts.map(contact => {
                const unread = getUnreadCount(contact.id);
                return (
                  <div
                    key={contact.id}
                    className={`chat-item ${currentChat?.id === contact.id && !currentChat?.isGroup ? 'active' : ''}`}
                    onClick={() => selectChat({ ...contact, isGroup: false })}
                  >
                    <span className="chat-avatar">{contact.avatar}</span>
                    <div className="chat-info">
                      <div className="chat-name">
                        {getDisplayName(contact)}
                        <span className={`status-dot ${contact.status}`}></span>
                      </div>
                      <div className="chat-number">{contact.number}</div>
                      <div className="chat-preview">{getLastMessage(contact.id, false) || '暂无消息'}</div>
                    </div>
                    {unread > 0 && (
                      <span className="unread-badge">{unread > 99 ? '99+' : unread}</span>
                    )}
                  </div>
                );
              })}
            </>
          )}

          {activeTab === 'contacts' && (
            <>
              {contacts.length === 0 ? (
                <div className="empty-hint">
                  <p>暂无好友</p>
                  <button className="hint-btn" onClick={() => setShowAddFriend(true)}>
                    添加好友
                  </button>
                </div>
              ) : (
                contacts.map(contact => (
                  <div
                    key={contact.id}
                    className={`chat-item ${currentChat?.id === contact.id ? 'active' : ''}`}
                    onClick={() => selectChat({ ...contact, isGroup: false })}
                  >
                    <span className="chat-avatar">{contact.avatar}</span>
                    <div className="chat-info">
                      <div className="chat-name">
                        {getDisplayName(contact)}
                        <span className={`status-dot ${contact.status}`}></span>
                      </div>
                      {contact.remark && <div className="chat-remark">昵称: {contact.nickname}</div>}
                      <div className="chat-number">{contact.number}</div>
                      <div className="chat-status">
                        {contact.status === 'online' ? '在线' : '离线'}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </>
          )}
        </div>
      </div>

      {/* 聊天区域 */}
      <div className="chat-main">
        {currentChat ? (
          <>
            {/* 聊天头部 */}
            <div className="chat-header">
              <div className="chat-title">
                <span className="chat-title-avatar">{currentChat.avatar}</span>
                <div className="chat-title-info">
                  <span className="chat-title-name">
                    {currentChat.isGroup ? currentChat.name : getDisplayName(currentChat)}
                  </span>
                  <span className="chat-title-number">
                    {currentChat.isGroup ? `群号: ${currentChat.number}` : currentChat.number}
                  </span>
                </div>
                {currentChat.isGroup && (
                  <span className="member-count">({currentChat.memberCount}人)</span>
                )}
              </div>
              {/* 聊天菜单 - 在右侧 */}
              <div className="chat-menu-container">
                <button className="menu-trigger" onClick={() => setShowChatMenu(!showChatMenu)}>
                  ···
                </button>
                {showChatMenu && (
                  <div className="dropdown-menu chat-dropdown">
                    {currentChat.isGroup ? (
                      <>
                        {currentChat.creator === user.id && (
                          <>
                            <div 
                              className="menu-item" 
                              onClick={() => { setEditModal({ type: 'groupName', title: '修改群名称', defaultValue: currentChat.name }); setShowChatMenu(false); }}
                            >
                              ✏️ 修改群名称
                            </div>
                            <div 
                              className="menu-item" 
                              onClick={() => { setShowGroupAdmin(true); setShowChatMenu(false); }}
                            >
                              ⚙️ 群管理
                            </div>
                          </>
                        )}
                        <div className="menu-item danger" onClick={handleLeaveGroup}>
                          🚪 退出群聊
                        </div>
                      </>
                    ) : (
                      <>
                        <div 
                          className="menu-item" 
                          onClick={() => { setEditModal({ type: 'remark', title: '修改备注', defaultValue: currentChat.remark || '' }); setShowChatMenu(false); }}
                        >
                          ✏️ 修改备注
                        </div>
                        <div className="menu-item danger" onClick={handleRemoveFriend}>
                          🗑️ 删除好友
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* 消息区域 */}
            <div className="messages-area">
              {getCurrentMessages().map((msg) => {
                const isMyMessage = msg.from === user.id;
                return (
                  <div
                    key={msg.id}
                    className={`message ${isMyMessage ? 'sent' : 'received'}`}
                  >
                    <span className="message-avatar">
                      {isMyMessage ? user.avatar : (msg.fromAvatar || currentChat.avatar)}
                    </span>
                    <div className="message-content">
                      {(currentChat?.isGroup || !isMyMessage) && (
                        <div className="message-sender">{isMyMessage ? user.nickname : msg.fromNickname}</div>
                      )}
                      <div className="message-bubble">{msg.content}</div>
                      <div className="message-time">{formatTime(msg.timestamp)}</div>
                    </div>
                  </div>
                );
              })}
              {isTyping && (
                <div className="typing-indicator">
                  <span>对方正在输入...</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* 输入区域 */}
            <div className="input-area">
              <div className="input-wrapper">
                <textarea
                  placeholder="输入消息..."
                  value={inputMessage}
                  onChange={handleInputChange}
                  onKeyPress={handleKeyPress}
                  rows="1"
                />
                <button 
                  className="send-btn"
                  onClick={handleSendMessage}
                  disabled={!inputMessage.trim()}
                >
                  发送
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="no-chat-selected">
            <div className="no-chat-content">
              <span className="no-chat-icon">💬</span>
              <h3>选择一个聊天</h3>
              <p>从左侧列表中选择好友或群组开始聊天</p>
            </div>
          </div>
        )}
      </div>

      {/* 弹窗 */}
      {showAddFriend && <AddFriendModal onClose={() => setShowAddFriend(false)} />}
      {showGroupModal && <GroupModal onClose={() => setShowGroupModal(false)} />}
      {editModal && (
        <EditModal
          type={editModal.type}
          title={editModal.title}
          defaultValue={editModal.defaultValue}
          onSave={
            editModal.type === 'remark' ? handleUpdateRemark :
            editModal.type === 'groupName' ? handleUpdateGroupName :
            handleUpdateNickname
          }
          onClose={() => setEditModal(null)}
        />
      )}
      {showGroupAdmin && currentChat && (
        <GroupAdminModal 
          group={currentChat} 
          onClose={handleGroupAdminClose} 
        />
      )}
      
      {/* 禁言提示 */}
      {muteMessage && (
        <div className="mute-toast">
          {muteMessage.message}
        </div>
      )}
    </div>
  );
}
