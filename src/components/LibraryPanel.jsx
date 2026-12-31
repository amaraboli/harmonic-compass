import { useState, useMemo, useRef } from 'react';
import { relatedSongs, romanTemplate, templateRelations } from '../engine/knowledge.js';
import { deleteSong, deleteTemplate, exportLibrary, importLibrary, seedFixtures } from '../engine/storage.js';
import { LibraryCard } from './LibraryCard.jsx';

function LibraryPanel({ library, onLoad, onRefresh, preferFlat }) {
  const [tab, setTab] = useState('templates'); // 'songs' or 'templates'
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('recent'); // 'recent' or 'frequency'
  const fileInputRef = useRef(null);

  // Knowledge-core connections, recomputed when the library changes
  const relations = useMemo(() => templateRelations(library.templates), [library.templates]);
  const songRelations = useMemo(() => relatedSongs(library.songs), [library.songs]);

  const items = tab === 'songs' ? library.songs : library.templates;

  const filtered = useMemo(() => {
    if (!search.trim()) return items;
    const q = search.toLowerCase();
    return items.filter(item => {
      if (tab === 'songs') {
        return (item.title || '').toLowerCase().includes(q) ||
               (item.artist || '').toLowerCase().includes(q) ||
               (item.label || '').toLowerCase().includes(q) ||
               (item.notes || '').toLowerCase().includes(q) ||
               (item.romanTemplate || []).join(' ').toLowerCase().includes(q);
      } else {
        return (item.romanTemplate || []).join(' ').toLowerCase().includes(q) ||
               (item.name || '').toLowerCase().includes(q) ||
               (item.notes || '').toLowerCase().includes(q) ||
               (item.sourceSongs || []).some(s => (s.songTitle||'').toLowerCase().includes(q));
      }
    });
  }, [items, search, tab]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    if (tab === 'templates' && sort === 'frequency') {
      arr.sort((a, b) => (b.songCount||0) - (a.songCount||0));
    } else {
      arr.sort((a, b) => (b.createdAt||0) - (a.createdAt||0));
    }
    return arr;
  }, [filtered, sort, tab]);

  const handleDelete = async (item, e) => {
    e.stopPropagation();
    if (!confirm(`Delete this ${item.type}?`)) return;
    if (item.type === 'song') await deleteSong(item.id);
    else await deleteTemplate(item.id);
    onRefresh();
  };

  /* Export defaults to your own songs — the built-in reference songs ship
     with the app, so writing them into a backup only pads the file and
     re-imports as duplicates elsewhere. Holding shift takes everything,
     for a true full snapshot. */
  const handleExport = async (e) => {
    const scope = e.shiftKey ? 'all' : 'user';
    const payload = await exportLibrary(scope);
    if (payload.songCount === 0 && payload.templateCount === 0 && scope === 'user') {
      alert('No personal songs or templates to export yet. Shift-click to include built-in references.');
    }
  };

  const handleSeed = async () => {
    const added = await seedFixtures();
    onRefresh();
    alert(added > 0 ? `Added ${added} reference song${added===1?'':'s'}.` : 'All reference songs are already in your library.');
  };

  const handleImport = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const r = await importLibrary(file);
      if (!r.ok) {
        alert('Import failed: ' + r.error);
      } else {
        onRefresh();
        const bits = [`Imported ${r.added} song${r.added===1?'':'s'}`];
        if (r.templatesAdded) bits.push(`${r.templatesAdded} template${r.templatesAdded===1?'':'s'} restored`);
        if (r.skipped + r.templatesSkipped) bits.push(`${r.skipped + r.templatesSkipped} already in your library`);
        if (r.malformed) bits.push(`${r.malformed} unreadable and skipped`);
        alert(bits.join(' · '));
      }
    } catch (err) {
      onRefresh();
      alert('Import failed: ' + err.message);
    }
    e.target.value = '';
  };

  return (
    <>
      <div className="lib-tabs">
        <button className={`lib-tab ${tab==='templates'?'sel':''}`} onClick={()=>setTab('templates')}>
          templates <span className="count">{library.templates.length}</span>
        </button>
        <button className={`lib-tab ${tab==='songs'?'sel':''}`} onClick={()=>setTab('songs')}>
          songs <span className="count">{library.songs.length}</span>
        </button>
        <div className="lib-utility">
          <button className="btn-utility" onClick={handleSeed} title="Add the built-in reference songs">samples</button>
          <button className="btn-utility" onClick={handleExport} title="Export personal songs and templates. Shift-click to include built-in references.">export</button>
          <button className="btn-utility" onClick={()=>fileInputRef.current.click()} title="Import from JSON">import</button>
          <input ref={fileInputRef} type="file" accept=".json" style={{display:'none'}} onChange={handleImport} />
        </div>
      </div>

      <div className="lib-controls">
        <input
          className="lib-search"
          placeholder={tab === 'songs' ? 'search by title, artist, or chords…' : 'search templates…'}
          value={search}
          onChange={e=>setSearch(e.target.value)}
        />
        {tab === 'templates' && (
          <select className="lib-sort" value={sort} onChange={e=>setSort(e.target.value)}>
            <option value="recent">most recent</option>
            <option value="frequency">most used</option>
          </select>
        )}
      </div>

      {sorted.length === 0 ? (
        <div className="lib-empty">
          {items.length === 0 ? (
            <>
              <strong>your library is empty.</strong><br/>
              save a progression to start building your harmonic vocabulary.<br/>
              the more you save, the more useful this becomes.
            </>
          ) : (
            <>nothing matches "{search}"</>
          )}
        </div>
      ) : (
        <div className="lib-grid">
          {sorted.map(item => (
            <LibraryCard
              key={item.id}
              item={item}
              kind={tab}
              onLoad={onLoad}
              onDelete={handleDelete}
              onRefresh={onRefresh}
              relations={tab === 'templates' ? relations[item.id] : songRelations[item.id]}
            />
          ))}
        </div>
      )}
    </>
  );
}



export { LibraryPanel };
