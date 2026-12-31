import { useEffect, useState } from 'react';
import { MessageSquare, X } from 'lucide-react';
import { RANKS, getRankInfo, type SupportTicket, type UserProfile } from '../game/data.ts';
import { apiGetMyTickets, apiSendSupport } from '../game/api.ts';
import { RankInsignia } from './Insignia.tsx';

export function RankModal({ profile, onClose }: { profile: UserProfile; onClose: () => void }) {
  const info = getRankInfo(profile.achievementPoints);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto border border-[#344036] bg-[#141a15] text-[#eef1ec]">
        <div className="flex items-center justify-between border-b border-[#273129] px-6 py-4">
          <div className="flex items-center gap-3">
            <RankInsignia stars={info.current.stars} size={34} />
            <div>
              <h2 className="font-display text-2xl font-bold tracking-wide text-[#f3f5f0]">
                {info.current.name}
              </h2>
              <p className="font-mono text-xs tabular-nums text-[#9fb09a]">
                {profile.username} · {profile.wins} Galibiyet · {profile.losses} Mağlubiyet
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center border border-[#2f3a31] text-[#b8c4b4] transition-colors hover:border-amber-500/60 hover:text-white"
            aria-label="Kapat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-[#aebba9]">Başarı Puanı</span>
            <span className="font-mono text-xl font-semibold tabular-nums text-amber-400">
              {profile.achievementPoints} / {info.next ? info.next.minPoints : info.current.threshold}
            </span>
          </div>
          <div className="mt-2.5 h-2.5 w-full overflow-hidden bg-[#212a22]">
            <div
              className="h-full bg-amber-500 transition-all duration-300"
              style={{ width: `${Math.round(info.progress * 100)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-[#95a491]">
            {info.next
              ? `${info.next.name} rütbesine terfi için ${info.remainingToNext} başarı puanı kaldı.`
              : info.isMastered
                ? 'Tüm rütbelerde zirveye ulaştın.'
                : `Mareşal zirvesine (6000) ${info.remainingToNext} puan kaldı.`}
          </p>

          <p className="mt-4 text-xs text-[#b8c4b4]">
            Her maç galibiyetinde <strong className="text-amber-300">+100 başarı puanı</strong> ve{' '}
            <strong className="text-emerald-400">+400 para</strong> kazanırsın.
          </p>

          <div className="mt-5 divide-y divide-[#252e26] border-t border-b border-[#252e26]">
            {RANKS.map((r) => {
              const reached = profile.achievementPoints >= r.minPoints;
              const active = r.id === info.current.id;
              return (
                <div
                  key={r.id}
                  className={`flex items-center justify-between py-3 ${active ? 'bg-amber-500/8 px-3 -mx-3' : ''}`}
                >
                  <div className="flex items-center gap-3">
                    <RankInsignia stars={r.stars} size={26} />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`font-semibold ${active ? 'text-amber-300' : reached ? 'text-[#eef1ec]' : 'text-[#7e8d7b]'}`}>
                          {r.name}
                        </span>
                        {active && <span className="font-mono text-[11px] text-amber-400">Aktif</span>}
                      </div>
                      <p className="text-xs text-[#899785]">{r.description}</p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-medium tabular-nums text-[#cfd8cc]">
                    {r.threshold}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SupportModal({ token, onClose }: { token: string; onClose: () => void }) {
  const [tab, setTab] = useState<'new' | 'mine'>('new');
  const [category, setCategory] = useState('Öneri');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [feedback, setFeedback] = useState('');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);

  const loadMine = async () => {
    setLoadingTickets(true);
    try {
      const list = await apiGetMyTickets(token);
      setTickets(list);
    } catch {
      setTickets([]);
    } finally {
      setLoadingTickets(false);
    }
  };

  useEffect(() => {
    loadMine();
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus('sending');
    setFeedback('');
    try {
      const created = await apiSendSupport(token, category, message);
      setTickets((prev) => [created, ...prev]);
      setStatus('sent');
      setFeedback('Talebin yetkililere iletildi. Yanıtlar "Taleplerim" sekmesinde görünecek.');
      setMessage('');
    } catch (err) {
      setStatus('error');
      setFeedback(err instanceof Error ? err.message : 'Gönderilemedi.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col border border-[#344036] bg-[#141a15] text-[#eef1ec]">
        <div className="flex items-center justify-between border-b border-[#273129] px-6 py-4">
          <h2 className="font-display text-2xl font-bold tracking-wide">
            Öneri · Şikayet · Destek
          </h2>
          <button
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center border border-[#2f3a31] text-[#b8c4b4] hover:text-white"
            aria-label="Kapat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex border-b border-[#273129]">
          <button
            onClick={() => setTab('new')}
            className={`flex-1 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
              tab === 'new'
                ? 'border-b-2 border-amber-500 bg-[#1a221b] text-amber-300'
                : 'text-[#95a491] hover:text-white'
            }`}
          >
            Yeni Talep
          </button>
          <button
            onClick={() => {
              setTab('mine');
              loadMine();
            }}
            className={`flex-1 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
              tab === 'mine'
                ? 'border-b-2 border-amber-500 bg-[#1a221b] text-amber-300'
                : 'text-[#95a491] hover:text-white'
            }`}
          >
            Taleplerim & Yanıtlar ({tickets.length})
          </button>
        </div>

        <div className="overflow-y-auto p-6">
          {tab === 'new' ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs text-[#9fb09a]">Kategori</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full border border-[#313d33] bg-[#0f1410] px-3 py-2.5 text-sm text-[#eef1ec] outline-none focus:border-amber-500"
                >
                  <option value="Öneri">Öneri</option>
                  <option value="Şikayet">Şikayet</option>
                  <option value="Destek Talebi">Destek Talebi</option>
                  <option value="Hata Bildirimi">Hata Bildirimi</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-[#9fb09a]">Mesajın</label>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={4}
                  maxLength={800}
                  required
                  placeholder="Görüşünü, şikayetini veya destek talebini açıkça yaz..."
                  className="w-full border border-[#313d33] bg-[#0f1410] px-3 py-2.5 text-sm text-[#eef1ec] outline-none focus:border-amber-500"
                />
              </div>
              {feedback && (
                <p className={`text-xs ${status === 'error' ? 'text-red-400' : 'text-emerald-400'}`}>
                  {feedback}
                </p>
              )}
              <div className="flex justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="border border-[#334036] px-4 py-2 text-sm text-[#c6d0c2] hover:bg-[#1e261f]"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={status === 'sending'}
                  className="bg-amber-600 px-5 py-2 text-sm font-semibold text-[#111510] transition-colors hover:bg-amber-500 disabled:opacity-60"
                >
                  {status === 'sending' ? 'Gönderiliyor...' : 'Gönder'}
                </button>
              </div>
            </form>
          ) : loadingTickets ? (
            <p className="py-8 text-center text-sm text-[#95a491]">Talepler yükleniyor...</p>
          ) : tickets.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#8d9d89]">
              <MessageSquare className="mx-auto mb-2 h-8 w-8 opacity-40" />
              Henüz gönderdiğin bir talep yok.
            </div>
          ) : (
            <div className="space-y-3">
              {tickets.map((t) => (
                <div key={t.id} className="border border-[#2b352c] bg-[#101511] p-4">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-amber-400">{t.category}</span>
                    <span className="font-mono text-[11px] text-[#7e8e7a]">
                      {new Date(t.createdAt).toLocaleString('tr-TR')}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-[#e1e7df] whitespace-pre-wrap">{t.message}</p>

                  {t.reply ? (
                    <div className="mt-3 border-l-2 border-emerald-500 bg-emerald-950/25 px-3 py-2">
                      <div className="font-mono text-[11px] font-semibold text-emerald-400">
                        Yetkili Yanıtı ({t.repliedBy || 'Yönetim'})
                      </div>
                      <p className="mt-1 text-xs text-emerald-100 whitespace-pre-wrap">{t.reply}</p>
                    </div>
                  ) : (
                    <div className="mt-2 font-mono text-[11px] text-[#7e8e7a]">
                      Yanıt bekleniyor...
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
