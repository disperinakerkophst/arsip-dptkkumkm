'use client';
import { useState, useMemo } from 'react';

/**
 * Input multi-tujuan surat: mendukung memilih dari daftar tujuan yang sudah ada
 * maupun mengetik penerima baru, serta menambahkan lebih dari satu tujuan.
 */
export default function TujuanMultiInput({ value = '', onChange, suggestions = [], required = false }) {
  const [inputValue, setInputValue] = useState('');
  const [isOpen, setIsOpen] = useState(false);

  const selectedList = useMemo(() => {
    if (!value) return [];
    return value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }, [value]);

  const filteredSuggestions = useMemo(() => {
    const q = inputValue.trim().toLowerCase();
    return suggestions
      .filter((item) => !selectedList.some((sel) => sel.toLowerCase() === item.toLowerCase()))
      .filter((item) => !q || item.toLowerCase().includes(q))
      .slice(0, 8);
  }, [suggestions, selectedList, inputValue]);

  const addMultipleTujuan = (items) => {
    const next = [...selectedList];
    items.forEach((raw) => {
      const trimmed = (raw || '').trim();
      if (trimmed && !next.some((item) => item.toLowerCase() === trimmed.toLowerCase())) {
        next.push(trimmed);
      }
    });
    if (next.length !== selectedList.length) {
      onChange(next.join(', '));
    }
  };

  const addTujuan = (rawText) => {
    const parts = (rawText || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) {
      addMultipleTujuan(parts);
    }
    setInputValue('');
    setIsOpen(false);
  };

  const removeTujuan = (indexToRemove) => {
    const next = selectedList.filter((_, idx) => idx !== indexToRemove);
    onChange(next.join(', '));
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (inputValue.trim()) {
        addTujuan(inputValue);
      }
    }
  };

  return (
    <div style={{ position: 'relative' }}>
      {selectedList.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.5rem' }}>
          {selectedList.map((item, idx) => (
            <span
              key={`${item}-${idx}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.3rem 0.65rem',
                borderRadius: '999px',
                background: 'rgba(168, 199, 250, 0.14)',
                border: '1px solid rgba(168, 199, 250, 0.35)',
                color: 'var(--primary)',
                fontSize: '0.8rem',
                fontWeight: '600',
              }}
            >
              {item}
              <button
                type="button"
                onClick={() => removeTujuan(idx)}
                title="Hapus tujuan"
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: 0,
                  lineHeight: 1,
                  fontSize: '0.95rem',
                }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <input
          type="text"
          value={inputValue}
          onChange={(e) => {
            const val = e.target.value;
            if (val.includes(',')) {
              const segments = val.split(',');
              const remainder = segments.pop() || '';
              addMultipleTujuan(segments);
              setInputValue(remainder);
            } else {
              setInputValue(val);
            }
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onBlur={() => {
            if (inputValue.trim()) {
              addTujuan(inputValue);
            } else {
              setTimeout(() => setIsOpen(false), 180);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            selectedList.length > 0
              ? 'Tambah tujuan lain atau pilih dari daftar...'
              : 'Pilih atau ketik tujuan surat baru...'
          }
          required={required && selectedList.length === 0}
          suppressHydrationWarning
          style={{ flex: 1 }}
        />
        <button
          type="button"
          onClick={() => addTujuan(inputValue)}
          style={{
            padding: '0 1rem',
            borderRadius: '8px',
            border: '1px solid rgba(168, 199, 250, 0.35)',
            background: 'rgba(168, 199, 250, 0.12)',
            color: 'var(--primary)',
            fontWeight: '600',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            fontSize: '0.85rem',
          }}
        >
          + Tambah
        </button>
      </div>

      {isOpen && filteredSuggestions.length > 0 && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '100%',
            marginTop: '0.25rem',
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--border-color)',
            borderRadius: '10px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.2)',
            zIndex: 50,
            maxHeight: '200px',
            overflowY: 'auto',
          }}
        >
          {filteredSuggestions.map((item) => (
            <button
              key={item}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                addTujuan(item);
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--surface-hover)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                padding: '0.6rem 0.9rem',
                background: 'transparent',
                border: 'none',
                borderBottom: '1px solid var(--border-color)',
                color: 'var(--text-main)',
                cursor: 'pointer',
                fontSize: '0.85rem',
                transition: 'background-color 0.15s ease',
              }}
            >
              {item}
            </button>
          ))}
        </div>
      )}

      <small style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
        Pilih dari daftar yang ada atau ketik penerima baru, lalu tekan Enter / klik + Tambah (bisa lebih dari satu).
      </small>
    </div>
  );
}
