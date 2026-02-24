import { useState } from 'react';
import { useUser } from '../context/AppContext';
import './GroupModal.css';

const GROUP_AVATARS = ['👥', '🎮', '💼', '📚', '🎵', '🎨', '🏠', '⚽', '🍕', '💡', '🌟', '🎉'];

export default function GroupModal({ onClose }) {
  const { searchGroups, createGroup, joinGroup, groups } = useUser();
  const [activeTab, setActiveTab] = useState('search');
  const [keyword, setKeyword] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  
  // 创建群组表单
  const [newGroup, setNewGroup] = useState({
    name: '',
    avatar: '👥',
    description: ''
  });

  const handleSearch = async () => {
    if (!keyword.trim()) return;
    
    setLoading(true);
    setMessage('');
    const data = await searchGroups(keyword);
    
    // 标记已加入的群组
    const joinedGroupIds = groups.map(g => g.id);
    const resultsWithStatus = (data.groups || []).map(g => ({
      ...g,
      isJoined: joinedGroupIds.includes(g.id)
    }));
    
    setResults(resultsWithStatus);
    setLoading(false);
    
    if (resultsWithStatus.length === 0) {
      setMessage('未找到相关群组');
    }
  };

  const handleJoinGroup = async (groupId) => {
    const data = await joinGroup(groupId);
    if (data.success) {
      setMessage('加入群组成功！');
      setResults(results.map(g => 
        g.id === groupId ? { ...g, isJoined: true } : g
      ));
    } else {
      setMessage(data.error || '加入失败');
    }
  };

  const handleCreateGroup = async () => {
    if (!newGroup.name.trim()) {
      setMessage('请输入群组名称');
      return;
    }
    
    setLoading(true);
    setMessage('');
    const data = await createGroup(newGroup);
    setLoading(false);
    
    if (data.success) {
      setMessage('群组创建成功！');
      setNewGroup({ name: '', avatar: '👥', description: '' });
      setTimeout(() => onClose(), 1500);
    } else {
      setMessage(data.error || '创建失败');
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter') {
      handleSearch();
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content group-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>群组</h3>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>
        
        <div className="tab-bar">
          <button 
            className={`tab-btn ${activeTab === 'search' ? 'active' : ''}`}
            onClick={() => { setActiveTab('search'); setMessage(''); }}
          >
            搜索加入
          </button>
          <button 
            className={`tab-btn ${activeTab === 'create' ? 'active' : ''}`}
            onClick={() => { setActiveTab('create'); setMessage(''); }}
          >
            创建群组
          </button>
        </div>

        {message && <div className="message">{message}</div>}

        {activeTab === 'search' && (
          <>
            <div className="search-box">
              <input
                type="text"
                placeholder="输入群组名称或群号搜索..."
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyPress={handleKeyPress}
              />
              <button onClick={handleSearch} disabled={loading}>
                {loading ? '搜索中...' : '搜索'}
              </button>
            </div>

            <div className="results-list">
              {results.map(group => (
                <div key={group.id} className="result-item">
                  <div className="group-info">
                    <span className="group-avatar">{group.avatar}</span>
                    <div className="details">
                      <div className="group-name">{group.name}</div>
                      <div className="group-number-display">群号: {group.number}</div>
                      <div className="group-meta">
                        {group.memberCount}人
                        {group.description && ` · ${group.description}`}
                      </div>
                    </div>
                  </div>
                  <button
                    className={`join-btn ${group.isJoined ? 'joined' : ''}`}
                    onClick={() => !group.isJoined && handleJoinGroup(group.id)}
                    disabled={group.isJoined}
                  >
                    {group.isJoined ? '已加入' : '加入'}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {activeTab === 'create' && (
          <div className="create-form">
            <div className="form-group">
              <label>群组名称</label>
              <input
                type="text"
                placeholder="请输入群组名称"
                value={newGroup.name}
                onChange={(e) => setNewGroup({ ...newGroup, name: e.target.value })}
              />
            </div>
            
            <div className="form-group">
              <label>群组头像</label>
              <div className="avatar-selector">
                {GROUP_AVATARS.map(avatar => (
                  <span
                    key={avatar}
                    className={`avatar-option ${newGroup.avatar === avatar ? 'selected' : ''}`}
                    onClick={() => setNewGroup({ ...newGroup, avatar })}
                  >
                    {avatar}
                  </span>
                ))}
              </div>
            </div>
            
            <div className="form-group">
              <label>群组简介（可选）</label>
              <textarea
                placeholder="请输入群组简介..."
                value={newGroup.description}
                onChange={(e) => setNewGroup({ ...newGroup, description: e.target.value })}
                rows={3}
              />
            </div>
            
            <button 
              className="create-btn"
              onClick={handleCreateGroup}
              disabled={loading || !newGroup.name.trim()}
            >
              {loading ? '创建中...' : '创建群组'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
