import { useState, useEffect } from 'react';
import { useUser } from '../context/AppContext';
import './GroupAdminModal.css';

export default function GroupAdminModal({ group, onClose }) {
  const { 
    user, getGroupDetails, inviteToGroup, muteUser, kickUser, dissolveGroup, 
    setMemberInvite, setMemberAddFriend, addGroupMemberFriend,
    contacts, searchUsers
  } = useUser();
  
  const [activeTab, setActiveTab] = useState('members');
  const [members, setMembers] = useState([]);
  const [groupInfo, setGroupInfo] = useState(null);
  const [message, setMessage] = useState('');
  
  // 搜索相关状态
  const [searchKeyword, setSearchKeyword] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchMode, setSearchMode] = useState('friends');

  const isGroupCreator = groupInfo?.creator === user?.id;

  useEffect(() => {
    loadGroupMembers();
  }, [group.id]);

  const loadGroupMembers = async () => {
    try {
      const data = await getGroupDetails(group.id);
      if (data.group) {
        setMembers(data.group.members || []);
        setGroupInfo(data.group);
      }
    } catch (error) {
      console.error('加载群成员失败:', error);
    }
  };

  // 获取可以邀请的好友（不在群里的好友）
  const getInviteableFriends = () => {
    const memberIds = members.map(m => m.id);
    return contacts.filter(c => !memberIds.includes(c.id));
  };

  // 搜索用户
  const handleSearchUsers = async () => {
    if (!searchKeyword.trim()) return;
    setLoading(true);
    try {
      const data = await searchUsers(searchKeyword);
      const memberIds = members.map(m => m.id);
      const filtered = (data.users || []).filter(u => !memberIds.includes(u.id));
      setSearchResults(filtered);
    } catch (error) {
      console.error('搜索用户失败:', error);
    }
    setLoading(false);
  };

  const handleInvite = async (friendId) => {
    try {
      const data = await inviteToGroup(group.id, friendId);
      if (data.success) {
        setMessage('邀请成功！');
        loadGroupMembers();
        setSearchResults([]);
        setSearchKeyword('');
      } else {
        setMessage(data.error || '邀请失败');
      }
    } catch (error) {
      setMessage('邀请失败');
    }
    setTimeout(() => setMessage(''), 3000);
  };

  // 添加群成员为好友
  const handleAddMemberFriend = async (memberId) => {
    try {
      const data = await addGroupMemberFriend(group.id, memberId);
      if (data.success) {
        setMessage('添加好友成功！');
      } else {
        setMessage(data.error || '添加失败');
      }
    } catch (error) {
      setMessage('添加失败');
    }
    setTimeout(() => setMessage(''), 3000);
  };

  const handleMute = async (userId, currentMuted) => {
    try {
      const data = await muteUser(group.id, userId, !currentMuted);
      if (data.success) {
        setMessage(currentMuted ? '已解除禁言' : '已禁言');
        loadGroupMembers();
      } else {
        setMessage(data.error || '操作失败');
      }
    } catch (error) {
      setMessage('操作失败');
    }
    setTimeout(() => setMessage(''), 3000);
  };

  const handleKick = async (userId, nickname) => {
    if (!window.confirm(`确定要将 ${nickname} 踢出群聊吗？`)) return;
    
    try {
      const data = await kickUser(group.id, userId);
      if (data.success) {
        setMessage('已踢出群聊');
        loadGroupMembers();
      } else {
        setMessage(data.error || '操作失败');
      }
    } catch (error) {
      setMessage('操作失败');
    }
    setTimeout(() => setMessage(''), 3000);
  };

  const handleDissolve = async () => {
    if (!window.confirm('确定要解散群聊吗？此操作不可恢复！')) return;
    if (!window.confirm('再次确认：解散后所有聊天记录将被删除，确定继续吗？')) return;
    
    try {
      const data = await dissolveGroup(group.id);
      if (data.success) {
        onClose(true);
      } else {
        setMessage(data.error || '解散失败');
      }
    } catch (error) {
      setMessage('解散失败');
    }
    setTimeout(() => setMessage(''), 3000);
  };

  // 设置单个成员的邀请权限
  const handleToggleMemberInvite = async (memberId, currentCanInvite) => {
    try {
      const data = await setMemberInvite(group.id, memberId, !currentCanInvite);
      if (data.success) {
        setMessage(!currentCanInvite ? '已允许该成员邀请他人' : '已禁止该成员邀请他人');
        loadGroupMembers();
      } else {
        setMessage(data.error || '操作失败');
      }
    } catch (error) {
      setMessage('操作失败');
    }
    setTimeout(() => setMessage(''), 3000);
  };

  // 群主设置成员添加好友权限
  const handleToggleMemberAddFriend = async () => {
    if (!groupInfo) return;
    try {
      const data = await setMemberAddFriend(group.id, !groupInfo.allowMemberAddFriend);
      if (data.success) {
        setMessage(!groupInfo.allowMemberAddFriend ? '已允许成员添加好友' : '已禁止成员添加好友');
        loadGroupMembers();
      } else {
        setMessage(data.error || '操作失败');
      }
    } catch (error) {
      setMessage('操作失败');
    }
    setTimeout(() => setMessage(''), 3000);
  };

  // 检查是否是好友
  const isFriend = (memberId) => {
    return contacts.some(c => c.id === memberId);
  };

  const inviteableFriends = getInviteableFriends();
  const canInvite = isGroupCreator || members.find(m => m.id === user?.id)?.canInvite;

  return (
    <div className="modal-overlay" onClick={() => onClose(false)}>
      <div className="group-admin-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{group.name}</h3>
          <button className="close-btn" onClick={() => onClose(false)}>✕</button>
        </div>

        <div className="admin-tabs">
          <button 
            className={`tab-btn ${activeTab === 'members' ? 'active' : ''}`}
            onClick={() => setActiveTab('members')}
          >
            群成员
          </button>
          {canInvite && (
            <button 
              className={`tab-btn ${activeTab === 'invite' ? 'active' : ''}`}
              onClick={() => setActiveTab('invite')}
            >
              邀请好友
            </button>
          )}
          {isGroupCreator && (
            <button 
              className={`tab-btn ${activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => setActiveTab('settings')}
            >
              群设置
            </button>
          )}
        </div>

        {message && <div className="admin-message">{message}</div>}

        <div className="admin-content">
          {activeTab === 'members' && (
            <div className="members-list">
              <div className="member-count-info">共 {members.length} 人</div>
              {members.map(member => (
                <div key={member.id} className="member-item">
                  <div className="member-info">
                    <span className="member-avatar">{member.avatar}</span>
                    <div className="member-details">
                      <span className="member-name">
                        {member.nickname}
                        {groupInfo?.creator === member.id && <span className="creator-badge">群主</span>}
                        {member.isMuted && <span className="muted-badge">禁言中</span>}
                        {member.canInvite === false && groupInfo?.creator !== member.id && (
                          <span className="no-invite-badge">禁止邀请</span>
                        )}
                      </span>
                      <span className="member-number">{member.number}</span>
                    </div>
                  </div>
                  
                  {/* 非群主成员：显示添加好友按钮 */}
                  {member.id !== user?.id && !isGroupCreator && (
                    <div className="member-actions">
                      {!isFriend(member.id) ? (
                        <button 
                          className="action-btn add-friend"
                          onClick={() => handleAddMemberFriend(member.id)}
                          disabled={!groupInfo?.allowMemberAddFriend}
                          title={!groupInfo?.allowMemberAddFriend ? '群主已禁止添加好友' : ''}
                        >
                          加好友
                        </button>
                      ) : (
                        <span className="already-friend">已是好友</span>
                      )}
                    </div>
                  )}
                  
                  {/* 群主：显示管理按钮 */}
                  {isGroupCreator && member.id !== user?.id && (
                    <div className="member-actions">
                      {!isFriend(member.id) && (
                        <button 
                          className="action-btn add-friend"
                          onClick={() => handleAddMemberFriend(member.id)}
                        >
                          加好友
                        </button>
                      )}
                      <button 
                        className={`action-btn ${member.canInvite ? 'unmute' : 'mute'}`}
                        onClick={() => handleToggleMemberInvite(member.id, member.canInvite)}
                        title={member.canInvite ? '禁止该成员邀请他人' : '允许该成员邀请他人'}
                      >
                        {member.canInvite ? '禁止邀请' : '允许邀请'}
                      </button>
                      <button 
                        className={`action-btn ${member.isMuted ? 'unmute' : 'mute'}`}
                        onClick={() => handleMute(member.id, member.isMuted)}
                      >
                        {member.isMuted ? '解禁' : '禁言'}
                      </button>
                      <button 
                        className="action-btn kick"
                        onClick={() => handleKick(member.id, member.nickname)}
                      >
                        踢出
                      </button>
                    </div>
                  )}
                  
                  {/* 群主自己显示"群主"标识 */}
                  {isGroupCreator && member.id === user?.id && (
                    <span className="self-label">（我）</span>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeTab === 'invite' && canInvite && (
            <div className="invite-section">
              {/* 切换模式 */}
              <div className="invite-mode-tabs">
                <button 
                  className={`mode-tab ${searchMode === 'friends' ? 'active' : ''}`}
                  onClick={() => { setSearchMode('friends'); setSearchResults([]); }}
                >
                  好友列表
                </button>
                <button 
                  className={`mode-tab ${searchMode === 'search' ? 'active' : ''}`}
                  onClick={() => setSearchMode('search')}
                >
                  搜索添加
                </button>
              </div>

              {searchMode === 'friends' && (
                <>
                  {inviteableFriends.length === 0 && (
                    <div className="no-friends-hint">
                      暂无可邀请的好友
                    </div>
                  )}
                  {inviteableFriends.length > 0 && (
                    <div className="friends-list">
                      <div className="invite-hint">选择好友邀请加入群聊</div>
                      {inviteableFriends.map(friend => (
                        <div key={friend.id} className="friend-item">
                          <div className="friend-info">
                            <span className="friend-avatar">{friend.avatar}</span>
                            <div className="friend-details">
                              <div className="friend-name">{friend.remark || friend.nickname}</div>
                              <div className="friend-number">{friend.number}</div>
                            </div>
                          </div>
                          <button 
                            className="invite-btn"
                            onClick={() => handleInvite(friend.id)}
                          >
                            邀请
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {searchMode === 'search' && (
                <>
                  <div className="search-box">
                    <input
                      type="text"
                      placeholder="搜索好友（号码或昵称）"
                      value={searchKeyword}
                      onChange={(e) => setSearchKeyword(e.target.value)}
                      onKeyPress={(e) => e.key === 'Enter' && handleSearchUsers()}
                    />
                    <button onClick={handleSearchUsers} disabled={loading}>
                      {loading ? '搜索中...' : '搜索'}
                    </button>
                  </div>
                  
                  {searchResults.length > 0 && (
                    <div className="search-results">
                      {searchResults.map(user => (
                        <div key={user.id} className="friend-item">
                          <div className="friend-info">
                            <span className="friend-avatar">{user.avatar}</span>
                            <div className="friend-details">
                              <div className="friend-name">{user.nickname}</div>
                              <div className="friend-number">{user.number}</div>
                            </div>
                          </div>
                          <button 
                            className="invite-btn"
                            onClick={() => handleInvite(user.id)}
                            disabled={!user.isFriend}
                            title={!user.isFriend ? '该用户不是你的好友' : ''}
                          >
                            {user.isFriend ? '邀请' : '非好友'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === 'settings' && isGroupCreator && (
            <div className="settings-section">
              <div className="setting-item">
                <div className="setting-info">
                  <h4>成员添加好友权限</h4>
                  <p>{groupInfo?.allowMemberAddFriend ? '当前允许成员添加其他成员为好友' : '当前禁止成员添加其他成员为好友'}</p>
                </div>
                <button 
                  className={`toggle-btn ${groupInfo?.allowMemberAddFriend ? 'enabled' : 'disabled'}`}
                  onClick={handleToggleMemberAddFriend}
                >
                  {groupInfo?.allowMemberAddFriend ? '禁止添加' : '允许添加'}
                </button>
              </div>
              
              <div className="setting-item danger-item">
                <div className="setting-info">
                  <h4>解散群聊</h4>
                  <p>解散后群聊将被删除，所有成员将被移出，聊天记录将被清空。</p>
                </div>
                <button className="dissolve-btn" onClick={handleDissolve}>
                  解散群聊
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
