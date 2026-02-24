import { useState } from 'react';
import { useUser } from '../context/AppContext';
import './AddFriendModal.css';

export default function AddFriendModal({ onClose }) {
  const { searchUsers, addFriend } = useUser();
  const [keyword, setKeyword] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const handleSearch = async () => {
    if (!keyword.trim()) return;
    
    setLoading(true);
    setMessage('');
    const data = await searchUsers(keyword);
    setResults(data.users || []);
    setLoading(false);
    
    if (data.users?.length === 0) {
      setMessage('未找到相关用户');
    }
  };

  const handleAddFriend = async (friendId) => {
    const data = await addFriend(friendId);
    if (data.success) {
      setMessage('添加好友成功！');
      // 更新列表中的状态
      setResults(results.map(u => 
        u.id === friendId ? { ...u, isFriend: true } : u
      ));
    } else {
      setMessage(data.error || '添加失败');
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter') {
      handleSearch();
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>添加好友</h3>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>
        
        <div className="search-box">
          <input
            type="text"
            placeholder="输入用户名、昵称或号码搜索..."
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyPress={handleKeyPress}
          />
          <button onClick={handleSearch} disabled={loading}>
            {loading ? '搜索中...' : '搜索'}
          </button>
        </div>

        {message && <div className="message">{message}</div>}

        <div className="results-list">
          {results.map(user => (
            <div key={user.id} className="result-item">
              <div className="user-info">
                <span className="avatar">{user.avatar}</span>
                <div className="details">
                  <div className="nickname">{user.nickname}</div>
                  <div className="user-number-display">号码: {user.number}</div>
                  <div className="username">@{user.username}</div>
                </div>
                <span className={`status ${user.status}`}></span>
              </div>
              <button
                className={`add-btn ${user.isFriend ? 'added' : ''}`}
                onClick={() => !user.isFriend && handleAddFriend(user.id)}
                disabled={user.isFriend}
              >
                {user.isFriend ? '已添加' : '添加'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
