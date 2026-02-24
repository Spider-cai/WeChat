import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';
import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: "http://localhost:5173",
    methods: ["GET", "POST"]
  }
});

app.use(cors());
app.use(express.json());

// 初始化SQLite数据库
const db = new Database(path.join(__dirname, 'wechat.db'));

// 创建数据表
db.exec(`
  -- 用户表
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    number TEXT UNIQUE NOT NULL,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    nickname TEXT NOT NULL,
    avatar TEXT DEFAULT '👤',
    status TEXT DEFAULT 'offline',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- 群组表
  CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY,
    number TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    avatar TEXT DEFAULT '👥',
    description TEXT DEFAULT '',
    creator_id TEXT,
    allow_member_invite INTEGER DEFAULT 1,
    allow_member_add_friend INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- 群组成员表
  CREATE TABLE IF NOT EXISTS group_members (
    group_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    is_muted INTEGER DEFAULT 0,
    can_invite INTEGER DEFAULT 1,
    joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (group_id, user_id)
  );

  -- 好友关系表
  CREATE TABLE IF NOT EXISTS friendships (
    user_id TEXT NOT NULL,
    friend_id TEXT NOT NULL,
    remark TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, friend_id)
  );

  -- 私聊消息表
  CREATE TABLE IF NOT EXISTS private_messages (
    id TEXT PRIMARY KEY,
    from_id TEXT NOT NULL,
    to_id TEXT NOT NULL,
    content TEXT NOT NULL,
    type TEXT DEFAULT 'text',
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- 群聊消息表
  CREATE TABLE IF NOT EXISTS group_messages (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    from_id TEXT NOT NULL,
    content TEXT NOT NULL,
    type TEXT DEFAULT 'text',
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- 未读消息计数表
  CREATE TABLE IF NOT EXISTS unread_counts (
    user_id TEXT NOT NULL,
    chat_id TEXT NOT NULL,
    count INTEGER DEFAULT 0,
    PRIMARY KEY (user_id, chat_id)
  );

  -- 已使用号码表
  CREATE TABLE IF NOT EXISTS used_numbers (
    number TEXT PRIMARY KEY
  );
`);

// 内存缓存
const userSockets = new Map();

// 生成11位不重复的数字号码
function generateUniqueNumber() {
  let number;
  let attempts = 0;
  do {
    number = Math.floor(Math.random() * 9 + 1).toString();
    for (let i = 0; i < 10; i++) {
      number += Math.floor(Math.random() * 10).toString();
    }
    attempts++;
    if (attempts > 10000) {
      throw new Error('无法生成唯一号码');
    }
  } while (db.prepare('SELECT number FROM used_numbers WHERE number = ?').get(number));
  
  db.prepare('INSERT INTO used_numbers (number) VALUES (?)').run(number);
  return number;
}

// 密码验证函数
function validatePassword(password) {
  if (!password || password.length < 8) {
    return { valid: false, message: '密码长度必须大于8位' };
  }
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  if (!hasLetter || !hasNumber) {
    return { valid: false, message: '密码必须包含字母和数字' };
  }
  return { valid: true };
}

// 用户注册
app.post('/api/register', (req, res) => {
  const { username, password, nickname, avatar } = req.body;
  
  const passwordValidation = validatePassword(password);
  if (!passwordValidation.valid) {
    return res.status(400).json({ error: passwordValidation.message });
  }
  
  const existingUser = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existingUser) {
    return res.status(400).json({ error: '用户名已存在' });
  }
  
  const userId = uuidv4();
  const userNumber = generateUniqueNumber();
  
  db.prepare(`
    INSERT INTO users (id, number, username, password, nickname, avatar)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(userId, userNumber, username, password, nickname || username, avatar || '👤');
  
  console.log(`✅ 新用户注册: ${nickname || username} (号码: ${userNumber})`);
  
  res.json({ 
    success: true, 
    user: { id: userId, number: userNumber, username, nickname: nickname || username, avatar: avatar || '👤' }
  });
});

// 用户登录
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  
  const user = db.prepare('SELECT * FROM users WHERE username = ? AND password = ?').get(username, password);
  if (!user) {
    return res.status(401).json({ error: '用户名或密码错误' });
  }
  
  res.json({ 
    success: true, 
    user: { id: user.id, number: user.number, username: user.username, nickname: user.nickname, avatar: user.avatar }
  });
});

// 获取联系人列表
app.get('/api/contacts/:userId', (req, res) => {
  const { userId } = req.params;
  
  const friends = db.prepare(`
    SELECT u.id, u.number, u.nickname, u.avatar, u.status, f.remark
    FROM friendships f
    JOIN users u ON f.friend_id = u.id
    WHERE f.user_id = ?
  `).all(userId);
  
  const groups = db.prepare(`
    SELECT g.id, g.number, g.name, g.avatar, g.creator_id, g.allow_member_invite,
           (SELECT COUNT(*) FROM group_members WHERE group_id = g.id) as member_count
    FROM group_members gm
    JOIN groups g ON gm.group_id = g.id
    WHERE gm.user_id = ?
  `).all(userId);
  
  res.json({ contacts: friends, groups: groups.map(g => ({ 
    ...g, 
    isGroup: true, 
    memberCount: g.member_count, 
    creator: g.creator_id,
    allowMemberInvite: g.allow_member_invite === 1
  })) });
});

// 搜索用户
app.get('/api/search-users/:userId', (req, res) => {
  const { userId } = req.params;
  const { keyword } = req.query;
  
  if (!keyword || keyword.trim() === '') {
    return res.json({ users: [] });
  }
  
  const lowerKeyword = `%${keyword.toLowerCase().trim()}%`;
  const friendIds = db.prepare('SELECT friend_id FROM friendships WHERE user_id = ?').all(userId).map(f => f.friend_id);
  
  const users = db.prepare(`
    SELECT id, number, username, nickname, avatar, status
    FROM users
    WHERE id != ? AND (LOWER(username) LIKE ? OR LOWER(nickname) LIKE ? OR number LIKE ?)
  `).all(userId, lowerKeyword, lowerKeyword, `%${keyword.trim()}%`);
  
  const results = users.map(u => ({
    ...u,
    isFriend: friendIds.includes(u.id)
  }));
  
  res.json({ users: results });
});

// 添加好友
app.post('/api/add-friend', (req, res) => {
  const { userId, friendId } = req.body;
  
  if (userId === friendId) {
    return res.status(400).json({ error: '不能添加自己为好友' });
  }
  
  const existing = db.prepare('SELECT * FROM friendships WHERE user_id = ? AND friend_id = ?').get(userId, friendId);
  if (existing) {
    return res.status(400).json({ error: '已经是好友了' });
  }
  
  db.prepare('INSERT INTO friendships (user_id, friend_id) VALUES (?, ?)').run(userId, friendId);
  db.prepare('INSERT INTO friendships (user_id, friend_id) VALUES (?, ?)').run(friendId, userId);
  
  res.json({ success: true, message: '添加好友成功' });
});

// 删除好友
app.post('/api/remove-friend', (req, res) => {
  const { userId, friendId } = req.body;
  
  db.prepare('DELETE FROM friendships WHERE user_id = ? AND friend_id = ?').run(userId, friendId);
  db.prepare('DELETE FROM friendships WHERE user_id = ? AND friend_id = ?').run(friendId, userId);
  
  res.json({ success: true, message: '删除好友成功' });
});

// 创建群组
app.post('/api/create-group', (req, res) => {
  const { userId, name, avatar, description } = req.body;
  
  if (!name || name.trim() === '') {
    return res.status(400).json({ error: '群组名称不能为空' });
  }
  
  const groupId = uuidv4();
  const groupNumber = generateUniqueNumber();
  
  db.prepare(`
    INSERT INTO groups (id, number, name, avatar, description, creator_id, allow_member_invite)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(groupId, groupNumber, name.trim(), avatar || '👥', description || '', userId, 1);
  
  db.prepare(`
    INSERT INTO group_members (group_id, user_id)
    VALUES (?, ?)
  `).run(groupId, userId);
  
  console.log(`✅ 新群组创建: ${name} (号码: ${groupNumber})`);
  
  res.json({ 
    success: true, 
    group: { id: groupId, number: groupNumber, name: name.trim(), avatar: avatar || '👥', description: description || '', memberCount: 1, creator: userId, allowMemberInvite: true }
  });
});

// 搜索群组
app.get('/api/search-groups', (req, res) => {
  const { keyword } = req.query;
  
  if (!keyword || keyword.trim() === '') {
    return res.json({ groups: [] });
  }
  
  const lowerKeyword = `%${keyword.toLowerCase().trim()}%`;
  
  const groups = db.prepare(`
    SELECT g.id, g.number, g.name, g.avatar, g.description, g.creator_id,
           (SELECT COUNT(*) FROM group_members WHERE group_id = g.id) as member_count
    FROM groups g
    WHERE LOWER(g.name) LIKE ? OR g.number LIKE ?
  `).all(lowerKeyword, `%${keyword.trim()}%`);
  
  res.json({ groups: groups.map(g => ({ ...g, memberCount: g.member_count, creator: g.creator_id })) });
});

// 加入群组
app.post('/api/join-group', (req, res) => {
  const { userId, groupId } = req.body;
  
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  if (!group) {
    return res.status(400).json({ error: '群组不存在' });
  }
  
  const existing = db.prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, userId);
  if (existing) {
    return res.status(400).json({ error: '已经在群组中' });
  }
  
  db.prepare('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)').run(groupId, userId);
  
  io.to(`group-${groupId}`).emit('memberJoined', { groupId, userId });
  
  res.json({ success: true, message: '加入群组成功' });
});

// 退出群组
app.post('/api/leave-group', (req, res) => {
  const { userId, groupId } = req.body;
  
  db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').run(groupId, userId);
  
  res.json({ success: true, message: '已退出群组' });
});

// 修改昵称
app.post('/api/update-nickname', (req, res) => {
  const { userId, nickname } = req.body;
  
  if (!nickname || nickname.trim() === '') {
    return res.status(400).json({ error: '昵称不能为空' });
  }
  
  db.prepare('UPDATE users SET nickname = ? WHERE id = ?').run(nickname.trim(), userId);
  
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  res.json({ success: true, user: { ...user, password: undefined } });
});

// 修改好友备注
app.post('/api/update-remark', (req, res) => {
  const { userId, friendId, remark } = req.body;
  
  db.prepare('UPDATE friendships SET remark = ? WHERE user_id = ? AND friend_id = ?').run(remark || '', userId, friendId);
  
  res.json({ success: true, message: '备注修改成功' });
});

// 修改群名称（仅群主）
app.post('/api/update-group-name', (req, res) => {
  const { userId, groupId, name } = req.body;
  
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  if (!group) {
    return res.status(400).json({ error: '群组不存在' });
  }
  
  if (group.creator_id !== userId) {
    return res.status(403).json({ error: '只有群主可以修改群名称' });
  }
  
  if (!name || name.trim() === '') {
    return res.status(400).json({ error: '群名称不能为空' });
  }
  
  db.prepare('UPDATE groups SET name = ? WHERE id = ?').run(name.trim(), groupId);
  
  io.to(`group-${groupId}`).emit('groupNameChanged', { groupId, name: name.trim() });
  
  res.json({ success: true, group: { id: groupId, name: name.trim() } });
});

// 邀请好友加入群聊（群主和成员都可以，但成员受个人权限限制）
app.post('/api/invite-to-group', (req, res) => {
  const { userId, groupId, inviteUserId } = req.body;
  
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  if (!group) {
    return res.status(400).json({ error: '群组不存在' });
  }
  
  // 检查邀请者是否在群中
  const inviterMember = db.prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, userId);
  if (!inviterMember) {
    return res.status(403).json({ error: '你不在该群组中' });
  }
  
  const isCreator = group.creator_id === userId;
  
  // 如果不是群主，检查该成员是否被允许邀请
  if (!isCreator && inviterMember.can_invite !== 1) {
    return res.status(403).json({ error: '你已被禁止邀请他人加入群聊' });
  }
  
  // 检查被邀请者是否是邀请者的好友
  const friendship = db.prepare('SELECT * FROM friendships WHERE user_id = ? AND friend_id = ?').get(userId, inviteUserId);
  if (!friendship) {
    return res.status(400).json({ error: '只能邀请你的好友加入群聊' });
  }
  
  // 检查被邀请者是否已在群中
  const existing = db.prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, inviteUserId);
  if (existing) {
    return res.status(400).json({ error: '该好友已在群组中' });
  }
  
  db.prepare('INSERT INTO group_members (group_id, user_id, can_invite) VALUES (?, ?, ?)').run(groupId, inviteUserId, 1);
  
  const inviteeSocketId = userSockets.get(inviteUserId);
  if (inviteeSocketId) {
    io.to(inviteeSocketId).emit('invitedToGroup', { groupId, groupName: group.name });
  }
  
  io.to(`group-${groupId}`).emit('memberJoined', { groupId, userId: inviteUserId });
  
  res.json({ success: true, message: '邀请成功' });
});

// 群主功能：禁言用户
app.post('/api/mute-user', (req, res) => {
  const { userId, groupId, muteUserId, mute } = req.body;
  
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  if (!group) {
    return res.status(400).json({ error: '群组不存在' });
  }
  
  if (group.creator_id !== userId) {
    return res.status(403).json({ error: '只有群主可以禁言' });
  }
  
  db.prepare('UPDATE group_members SET is_muted = ? WHERE group_id = ? AND user_id = ?').run(mute ? 1 : 0, groupId, muteUserId);
  
  const muteUserSocketId = userSockets.get(muteUserId);
  if (muteUserSocketId) {
    io.to(muteUserSocketId).emit('muted', { groupId, muted: mute });
  }
  
  res.json({ success: true, message: mute ? '已禁言' : '已解除禁言' });
});

// 群主功能：踢出用户
app.post('/api/kick-user', (req, res) => {
  const { userId, groupId, kickUserId } = req.body;
  
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  if (!group) {
    return res.status(400).json({ error: '群组不存在' });
  }
  
  if (group.creator_id !== userId) {
    return res.status(403).json({ error: '只有群主可以踢出用户' });
  }
  
  if (group.creator_id === kickUserId) {
    return res.status(400).json({ error: '不能踢出群主' });
  }
  
  db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').run(groupId, kickUserId);
  
  const kickUserSocketId = userSockets.get(kickUserId);
  if (kickUserSocketId) {
    io.to(kickUserSocketId).emit('kickedFromGroup', { groupId });
  }
  
  io.to(`group-${groupId}`).emit('memberKicked', { groupId, userId: kickUserId });
  
  res.json({ success: true, message: '已踢出用户' });
});

// 群主功能：解散群聊
app.post('/api/dissolve-group', (req, res) => {
  const { userId, groupId } = req.body;
  
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  if (!group) {
    return res.status(400).json({ error: '群组不存在' });
  }
  
  if (group.creator_id !== userId) {
    return res.status(403).json({ error: '只有群主可以解散群聊' });
  }
  
  const members = db.prepare('SELECT user_id FROM group_members WHERE group_id = ?').all(groupId);
  
  db.prepare('DELETE FROM group_messages WHERE group_id = ?').run(groupId);
  db.prepare('DELETE FROM group_members WHERE group_id = ?').run(groupId);
  db.prepare('DELETE FROM groups WHERE id = ?').run(groupId);
  
  members.forEach(m => {
    const socketId = userSockets.get(m.user_id);
    if (socketId) {
      io.to(socketId).emit('groupDissolved', { groupId });
    }
  });
  
  res.json({ success: true, message: '群聊已解散' });
});

// 群主功能：设置单个成员的邀请权限
app.post('/api/set-member-invite', (req, res) => {
  const { userId, groupId, memberId, canInvite } = req.body;
  
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  if (!group) {
    return res.status(400).json({ error: '群组不存在' });
  }
  
  if (group.creator_id !== userId) {
    return res.status(403).json({ error: '只有群主可以设置邀请权限' });
  }
  
  if (memberId === userId) {
    return res.status(400).json({ error: '不能修改群主的权限' });
  }
  
  // 检查该成员是否在群中
  const member = db.prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, memberId);
  if (!member) {
    return res.status(400).json({ error: '该用户不在群组中' });
  }
  
  db.prepare('UPDATE group_members SET can_invite = ? WHERE group_id = ? AND user_id = ?').run(canInvite ? 1 : 0, groupId, memberId);
  
  // 通知该成员权限变更
  const memberSocketId = userSockets.get(memberId);
  if (memberSocketId) {
    io.to(memberSocketId).emit('memberInvitePermissionChanged', { groupId, canInvite });
  }
  
  res.json({ success: true, message: canInvite ? '已允许该成员邀请他人' : '已禁止该成员邀请他人' });
});

// 群主功能：设置是否允许成员添加其他成员为好友
app.post('/api/set-member-add-friend', (req, res) => {
  const { userId, groupId, allow } = req.body;
  
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  if (!group) {
    return res.status(400).json({ error: '群组不存在' });
  }
  
  if (group.creator_id !== userId) {
    return res.status(403).json({ error: '只有群主可以设置此权限' });
  }
  
  db.prepare('UPDATE groups SET allow_member_add_friend = ? WHERE id = ?').run(allow ? 1 : 0, groupId);
  
  // 通知群成员权限变更
  io.to(`group-${groupId}`).emit('memberAddFriendPermissionChanged', { groupId, allowMemberAddFriend: allow });
  
  res.json({ success: true, message: allow ? '已允许成员添加好友' : '已禁止成员添加好友' });
});

// 添加群成员为好友
app.post('/api/add-group-member-friend', (req, res) => {
  const { userId, groupId, friendId } = req.body;
  
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  if (!group) {
    return res.status(400).json({ error: '群组不存在' });
  }
  
  // 检查是否允许成员添加好友
  if (group.allow_member_add_friend !== 1) {
    return res.status(403).json({ error: '群主已禁止成员添加好友' });
  }
  
  // 检查两人是否都在群里
  const userMember = db.prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, userId);
  const friendMember = db.prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, friendId);
  
  if (!userMember || !friendMember) {
    return res.status(400).json({ error: '双方都必须在群组中' });
  }
  
  if (userId === friendId) {
    return res.status(400).json({ error: '不能添加自己为好友' });
  }
  
  // 检查是否已经是好友
  const existing = db.prepare('SELECT * FROM friendships WHERE user_id = ? AND friend_id = ?').get(userId, friendId);
  if (existing) {
    return res.status(400).json({ error: '已经是好友了' });
  }
  
  // 双向添加好友
  db.prepare('INSERT INTO friendships (user_id, friend_id) VALUES (?, ?)').run(userId, friendId);
  db.prepare('INSERT INTO friendships (user_id, friend_id) VALUES (?, ?)').run(friendId, userId);
  
  res.json({ success: true, message: '添加好友成功' });
});

// 获取群组详情
app.get('/api/group/:groupId', (req, res) => {
  const { groupId } = req.params;
  
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  if (!group) {
    return res.status(404).json({ error: '群组不存在' });
  }
  
  const members = db.prepare(`
    SELECT u.id, u.number, u.nickname, u.avatar, u.status, gm.is_muted, gm.can_invite
    FROM group_members gm
    JOIN users u ON gm.user_id = u.id
    WHERE gm.group_id = ?
  `).all(groupId);
  
  res.json({ 
    group: {
      id: group.id,
      number: group.number,
      name: group.name,
      avatar: group.avatar,
      description: group.description,
      creator: group.creator_id,
      allowMemberAddFriend: group.allow_member_add_friend === 1,
      members: members.map(m => ({ 
        ...m, 
        isMuted: m.is_muted === 1,
        canInvite: m.can_invite === 1
      })),
      createdAt: group.created_at
    }
  });
});

// 获取聊天记录
app.get('/api/messages/:userId/:targetId', (req, res) => {
  const { userId, targetId } = req.params;
  
  const messages = db.prepare(`
    SELECT m.*, u.nickname as fromNickname, u.avatar as fromAvatar
    FROM private_messages m
    JOIN users u ON m.from_id = u.id
    WHERE (m.from_id = ? AND m.to_id = ?) OR (m.from_id = ? AND m.to_id = ?)
    ORDER BY m.timestamp ASC
  `).all(userId, targetId, targetId, userId);
  
  // 统一字段名，与实时消息格式一致
  const formattedMessages = messages.map(m => ({
    id: m.id,
    from: m.from_id,
    to: m.to_id,
    fromNickname: m.fromNickname,
    fromAvatar: m.fromAvatar,
    content: m.content,
    type: m.type,
    timestamp: m.timestamp
  }));
  
  res.json({ messages: formattedMessages });
});

// 获取群聊记录
app.get('/api/group-messages/:groupId', (req, res) => {
  const { groupId } = req.params;
  
  const messages = db.prepare(`
    SELECT m.*, u.nickname as fromNickname, u.avatar as fromAvatar
    FROM group_messages m
    JOIN users u ON m.from_id = u.id
    WHERE m.group_id = ?
    ORDER BY m.timestamp ASC
  `).all(groupId);
  
  // 统一字段名，与实时消息格式一致
  const formattedMessages = messages.map(m => ({
    id: m.id,
    from: m.from_id,
    groupId: m.group_id,
    fromNickname: m.fromNickname,
    fromAvatar: m.fromAvatar,
    content: m.content,
    type: m.type,
    timestamp: m.timestamp
  }));
  
  res.json({ messages: formattedMessages });
});

// 获取未读消息数
app.get('/api/unread/:userId', (req, res) => {
  const { userId } = req.params;
  
  const unread = db.prepare('SELECT chat_id, count FROM unread_counts WHERE user_id = ?').all(userId);
  const result = {};
  unread.forEach(u => result[u.chat_id] = u.count);
  
  res.json({ unread: result });
});

// 清除未读消息数
app.post('/api/clear-unread', (req, res) => {
  const { userId, chatId } = req.body;
  
  db.prepare('DELETE FROM unread_counts WHERE user_id = ? AND chat_id = ?').run(userId, chatId);
  
  res.json({ success: true });
});

// Socket.io 连接处理
io.on('connection', (socket) => {
  console.log('用户连接:', socket.id);
  
  socket.on('login', (userId) => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (user) {
      db.prepare('UPDATE users SET status = ? WHERE id = ?').run('online', userId);
      userSockets.set(userId, socket.id);
      socket.userId = userId;
      
      const groups = db.prepare('SELECT group_id FROM group_members WHERE user_id = ?').all(userId);
      groups.forEach(g => {
        socket.join(`group-${g.group_id}`);
      });
      
      io.emit('userOnline', { userId, user: { ...user, password: undefined } });
    }
  });
  
  socket.on('privateMessage', (data) => {
    const { from, to, content, type = 'text' } = data;
    const fromUser = db.prepare('SELECT * FROM users WHERE id = ?').get(from);
    const toUser = db.prepare('SELECT * FROM users WHERE id = ?').get(to);
    
    if (!fromUser || !toUser) return;
    
    const messageId = uuidv4();
    const timestamp = new Date().toISOString();
    
    db.prepare(`
      INSERT INTO private_messages (id, from_id, to_id, content, type, timestamp)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(messageId, from, to, content, type, timestamp);
    
    const message = {
      id: messageId,
      from, to,
      fromNickname: fromUser.nickname,
      fromAvatar: fromUser.avatar,
      content, type, timestamp
    };
    
    db.prepare(`
      INSERT INTO unread_counts (user_id, chat_id, count) VALUES (?, ?, 1)
      ON CONFLICT(user_id, chat_id) DO UPDATE SET count = count + 1
    `).run(to, from);
    
    const unreadCount = db.prepare('SELECT count FROM unread_counts WHERE user_id = ? AND chat_id = ?').get(to, from);
    
    const toSocketId = userSockets.get(to);
    if (toSocketId) {
      io.to(toSocketId).emit('privateMessage', message);
      io.to(toSocketId).emit('unreadUpdate', { chatId: from, count: unreadCount.count });
    }
    socket.emit('privateMessage', message);
  });
  
  socket.on('groupMessage', (data) => {
    const { from, groupId, content, type = 'text' } = data;
    const fromUser = db.prepare('SELECT * FROM users WHERE id = ?').get(from);
    const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
    
    if (!fromUser || !group) return;
    
    const member = db.prepare('SELECT is_muted FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, from);
    if (member && member.is_muted === 1) {
      const socketId = userSockets.get(from);
      if (socketId) {
        io.to(socketId).emit('muted', { groupId, muted: true, message: '你已被禁言，无法发送消息' });
      }
      return;
    }
    
    const messageId = uuidv4();
    const timestamp = new Date().toISOString();
    
    db.prepare(`
      INSERT INTO group_messages (id, group_id, from_id, content, type, timestamp)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(messageId, groupId, from, content, type, timestamp);
    
    const message = {
      id: messageId,
      from,
      fromNickname: fromUser.nickname,
      fromAvatar: fromUser.avatar,
      groupId,
      content, type, timestamp
    };
    
    const members = db.prepare('SELECT user_id FROM group_members WHERE group_id = ? AND user_id != ?').all(groupId, from);
    members.forEach(m => {
      db.prepare(`
        INSERT INTO unread_counts (user_id, chat_id, count) VALUES (?, ?, 1)
        ON CONFLICT(user_id, chat_id) DO UPDATE SET count = count + 1
      `).run(m.user_id, groupId);
      
      const unreadCount = db.prepare('SELECT count FROM unread_counts WHERE user_id = ? AND chat_id = ?').get(m.user_id, groupId);
      const memberSocketId = userSockets.get(m.user_id);
      if (memberSocketId) {
        io.to(memberSocketId).emit('unreadUpdate', { chatId: groupId, count: unreadCount.count });
      }
    });
    
    io.to(`group-${groupId}`).emit('groupMessage', message);
  });
  
  socket.on('typing', (data) => {
    const { from, to, isTyping } = data;
    const toSocketId = userSockets.get(to);
    if (toSocketId) {
      io.to(toSocketId).emit('typing', { from, isTyping });
    }
  });
  
  socket.on('groupTyping', (data) => {
    const { from, groupId, isTyping } = data;
    socket.to(`group-${groupId}`).emit('groupTyping', { from, isTyping });
  });
  
  socket.on('disconnect', () => {
    if (socket.userId) {
      db.prepare('UPDATE users SET status = ? WHERE id = ?').run('offline', socket.userId);
      userSockets.delete(socket.userId);
      io.emit('userOffline', { userId: socket.userId });
    }
    console.log('用户断开连接:', socket.id);
  });
});

const PORT = 3000;
httpServer.listen(PORT, () => {
  console.log(`🚀 服务器运行在 http://localhost:${PORT}`);
});
