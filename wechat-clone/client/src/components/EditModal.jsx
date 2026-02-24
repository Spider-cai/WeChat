import { useState } from 'react';
import './EditModal.css';

export default function EditModal({ type, title, defaultValue, onSave, onClose }) {
  const [value, setValue] = useState(defaultValue || '');
  const [loading, setLoading] = useState(false);

  const handleSave = async () => {
    setLoading(true);
    await onSave(value.trim());
    setLoading(false);
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="edit-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={type === 'remark' ? '请输入备注名' : '请输入新名称'}
            autoFocus
          />
        </div>
        <div className="modal-footer">
          <button className="cancel-btn" onClick={onClose}>取消</button>
          <button className="save-btn" onClick={handleSave} disabled={loading || !value.trim()}>
            {loading ? '保存中...' : '确定'}
          </button>
        </div>
      </div>
    </div>
  );
}
