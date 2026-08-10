import { useState } from 'react';
import { cVersionDisplay, romanTemplateDisplay } from '../engine/knowledge.js';
import { saveSong, saveTemplateOnly, updateSong } from '../engine/storage.js';

function SaveModal({ chords, primaryKey, preferFlat, timeSignature, defaultBeats, sections, loadedFrom, onClose, onSaved }) {
  const isUpdate = loadedFrom && loadedFrom.type === 'song' && loadedFrom.id;
  const [mode, setMode] = useState('song'); // 'song' or 'template'
  const [saveKind, setSaveKind] = useState(isUpdate ? 'update' : 'new'); // 'update' or 'new'
  const [title, setTitle] = useState(isUpdate ? loadedFrom.title : '');
  const [artist, setArtist] = useState(isUpdate ? (loadedFrom.artist || '') : '');
  const [label, setLabel] = useState(isUpdate ? (loadedFrom.label || '') : '');
  const [notes, setNotes] = useState(isUpdate ? (loadedFrom.notes || '') : '');
  const [saving, setSaving] = useState(false);

  if (!primaryKey || chords.length === 0) return null;

  const romanStr = romanTemplateDisplay(chords, primaryKey.tonic, primaryKey.mode);
  const cStr = cVersionDisplay(chords, primaryKey.tonic, preferFlat);
  const keyName = primaryKey.name + ' ' + primaryKey.mode;
  const hasTempo = timeSignature !== null || defaultBeats !== null;

  const handleSave = async () => {
    setSaving(true);
    if (mode === 'song') {
      const fields = {
        title: title.trim() || 'Untitled',
        artist: artist.trim(),
        label: label.trim(),
        notes: notes.trim(),
        originalKey: primaryKey.tonic,
        mode: primaryKey.mode,
        chords,
        sections: sections || [],
        timeSignature,
        defaultBeats,
      };
      const saved = (isUpdate && saveKind === 'update')
        ? await updateSong(loadedFrom.id, fields)
        : await saveSong(fields);
      onSaved && onSaved(saved);
    } else {
      const saved = await saveTemplateOnly({
        chords,
        originalKey: primaryKey.tonic,
        mode: primaryKey.mode,
        defaultBeats,
      });
      onSaved && onSaved(saved);
    }
    setSaving(false);
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{isUpdate && saveKind === 'update' ? 'update in library' : 'save to library'}</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          <div className="modal-preview">
            <div className="modal-preview-roman">{romanStr}</div>
            <div className="modal-preview-c">{cStr}</div>
            <div style={{fontFamily:'var(--mono)', fontSize:'9px', color:'var(--mute)', letterSpacing:'0.12em', textTransform:'uppercase', marginTop:'6px'}}>
              detected key: {keyName}
              {hasTempo && (
                <span> · {timeSignature || '—'} · default {defaultBeats === 0.5 ? '½' : defaultBeats === 1.5 ? '1½' : defaultBeats} beat{defaultBeats===1?'':'s'}</span>
              )}
            </div>
          </div>

          {isUpdate && (
            <div className="modal-field">
              <label className="modal-label">this came from "{loadedFrom.title}"</label>
              <div style={{display:'flex', gap:'8px'}}>
                <button
                  className={saveKind === 'update' ? 'btn-primary' : 'btn-ghost'}
                  onClick={()=>setSaveKind('update')}
                  style={{flex:1}}
                >update it — keep my changes</button>
                <button
                  className={saveKind === 'new' ? 'btn-primary' : 'btn-ghost'}
                  onClick={()=>{ setSaveKind('new'); setTitle(''); }}
                  style={{flex:1}}
                >save as something new</button>
              </div>
            </div>
          )}

          <div className="modal-field">
            <label className="modal-label">save as</label>
            <div style={{display:'flex', gap:'8px'}}>
              <button
                className={mode === 'song' ? 'btn-primary' : 'btn-ghost'}
                onClick={()=>setMode('song')}
                style={{flex:1}}
              >song (with title) + template</button>
              <button
                className={mode === 'template' ? 'btn-primary' : 'btn-ghost'}
                onClick={()=>setMode('template')}
                style={{flex:1}}
              >template only</button>
            </div>
          </div>

          {mode === 'song' && (
            <>
              <div className="modal-field">
                <label className="modal-label">song title</label>
                <input
                  className="modal-input"
                  placeholder="e.g. Vienna"
                  value={title}
                  onChange={e=>setTitle(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="modal-field">
                <label className="modal-label">artist (optional)</label>
                <input
                  className="modal-input"
                  placeholder="e.g. Billy Joel"
                  value={artist}
                  onChange={e=>setArtist(e.target.value)}
                />
              </div>
              <div className="modal-field">
                <label className="modal-label">section (optional)</label>
                <input
                  className="modal-input"
                  placeholder="e.g. verse, chorus, bridge, intro turnaround"
                  value={label}
                  onChange={e=>setLabel(e.target.value)}
                />
              </div>
              <div className="modal-field">
                <label className="modal-label">your understanding (optional)</label>
                <textarea
                  className="modal-input"
                  style={{minHeight:'64px', resize:'vertical', fontFamily:'var(--serif)'}}
                  placeholder="why it works, what to hear, improv ideas — so future you doesn't redo the understanding"
                  value={notes}
                  onChange={e=>setNotes(e.target.value)}
                />
              </div>
            </>
          )}

          {mode === 'template' && (
            <div style={{fontFamily:'var(--serif)', fontSize:'13px', fontStyle:'italic', color:'var(--mute)', lineHeight:1.5, marginBottom:'12px'}}>
              The template is named by its progression itself ({romanStr}). If this template already exists, it will simply be deduplicated — you don't need to worry about duplicates.
            </div>
          )}

          <div className="modal-actions">
            <button className="btn-ghost" onClick={onClose}>cancel</button>
            <button className="btn-primary" onClick={handleSave} disabled={saving || (mode==='song' && !title.trim())}>
              {saving ? 'saving…' : 'save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}



export { SaveModal };
