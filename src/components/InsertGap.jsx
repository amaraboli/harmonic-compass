import { useEffect, useRef } from 'react';

/* ============================================================
   LIBRARY COMPONENTS
   ============================================================ */

// Small clickable gap between chord cells: hover for + button, click to insert.
// Also acts as a drop zone when a chord is being dragged.
function InsertGap({ idx, isOpen, insertText, onOpen, onClose, onChangeText, onSubmit, isDragOver, onDragOver, onDrop }) {
  const inputRef = useRef(null);
  useEffect(() => {
    if (isOpen && inputRef.current) inputRef.current.focus();
  }, [isOpen]);

  return (
    <div
      className={`insert-gap ${isDragOver ? 'drop-target' : ''}`}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {!isOpen && (
        <button
          className="insert-btn"
          onClick={(e) => { e.stopPropagation(); onOpen(); }}
          title="insert chord here"
        >+</button>
      )}
      {isOpen && (
        <div className="insert-input-wrap" onClick={(e) => e.stopPropagation()}>
          <input
            ref={inputRef}
            value={insertText}
            placeholder="e.g. F or Am7 G"
            onChange={(e) => onChangeText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSubmit();
              if (e.key === 'Escape') onClose();
            }}
          />
          <button onClick={onSubmit}>add</button>
          <button className="cancel" onClick={onClose}>×</button>
        </div>
      )}
    </div>
  );
}

// Tempo bar — shows current time signature + default beats, expandable to set them.


export { InsertGap };
