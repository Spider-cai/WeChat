import { useState } from 'react';
import { useUser } from '../context/AppContext';
import './LoginScreen.css';

const AVATARS = ['😀', '😎', '🥳', '🤩', '😊', '🤠', '👨', '👩', '🧑', '👴', '👵', '👦', '👧'];

export default function LoginScreen() {
  const { login, register } = useUser();
  const [isLogin, setIsLogin] = useState(true);
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    nickname: '',
    avatar: '😀'
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // 前端密码验证
  const validatePassword = (password) => {
    if (password.length < 8) {
      return '密码长度必须大于8位';
    }
    const hasLetter = /[a-zA-Z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    if (!hasLetter || !hasNumber) {
      return '密码必须包含字母和数字';
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    
    // 注册时前端验证密码
    if (!isLogin) {
      const passwordError = validatePassword(formData.password);
      if (passwordError) {
        setError(passwordError);
        return;
      }
    }
    
    setLoading(true);

    try {
      let result;
      if (isLogin) {
        result = await login(formData.username, formData.password);
      } else {
        result = await register(formData);
      }

      if (!result.success) {
        setError(result.error || '操作失败');
      }
    } catch (err) {
      setError('网络错误，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-header">
          <div className="logo">💬</div>
          <h1>微信聊天室</h1>
          <p>{isLogin ? '欢迎回来' : '创建新账号'}</p>
        </div>

        <form onSubmit={handleSubmit} className="login-form">
          {!isLogin && (
            <>
              <div className="form-group">
                <label>昵称</label>
                <input
                  type="text"
                  placeholder="请输入昵称"
                  value={formData.nickname}
                  onChange={(e) => setFormData({ ...formData, nickname: e.target.value })}
                  required={!isLogin}
                />
              </div>
              <div className="form-group">
                <label>头像</label>
                <div className="avatar-selector">
                  {AVATARS.map(avatar => (
                    <span
                      key={avatar}
                      className={`avatar-option ${formData.avatar === avatar ? 'selected' : ''}`}
                      onClick={() => setFormData({ ...formData, avatar })}
                    >
                      {avatar}
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="form-group">
            <label>用户名</label>
            <input
              type="text"
              placeholder="请输入用户名"
              value={formData.username}
              onChange={(e) => setFormData({ ...formData, username: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label>密码</label>
            <input
              type="password"
              placeholder={isLogin ? "请输入密码" : "请输入密码（8位以上，含字母和数字）"}
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              required
            />
            {!isLogin && (
              <div className="password-hint">密码要求：长度大于8位，必须包含字母和数字</div>
            )}
          </div>

          {error && <div className="error-message">{error}</div>}

          <button type="submit" className="submit-btn" disabled={loading}>
            {loading ? '处理中...' : (isLogin ? '登录' : '注册')}
          </button>
        </form>

        <div className="login-footer">
          <span>{isLogin ? '没有账号？' : '已有账号？'}</span>
          <button
            type="button"
            className="switch-btn"
            onClick={() => {
              setIsLogin(!isLogin);
              setError('');
            }}
          >
            {isLogin ? '立即注册' : '立即登录'}
          </button>
        </div>

        <div className="demo-hint">
          <p>💡 提示：先注册一个账号，然后可以在另一个浏览器窗口登录其他账号进行聊天测试</p>
          <p className="multi-login-hint">🔒 支持多用户同时在线聊天，可开启多个浏览器窗口测试</p>
        </div>
      </div>
    </div>
  );
}
