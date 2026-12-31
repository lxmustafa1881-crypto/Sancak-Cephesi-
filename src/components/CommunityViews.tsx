import { useEffect, useState } from 'react';
import { ArrowLeft, Megaphone, Package, ShoppingBag } from 'lucide-react';
import { UNIT_MAP, getPackEntries, type Announcement, type StoreItem, type UserProfile } from '../game/data.ts';
import { apiBuyStoreItem, apiGetAnnouncements, apiGetStore } from '../game/api.ts';
import { audio } from '../game/audio.ts';
import { UnitSilhouette } from './Insignia.tsx';

export function StoreView({
  token,
  profile,
  onProfileUpdated,
  onBack,
}: {
  token: string;
  profile: UserProfile;
  onProfileUpdated: (profile: UserProfile) => void;
  onBack: () => void;
}) {
  const [items, setItems] = useState<StoreItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const list = await apiGetStore();
      setItems(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleBuy = async (itemId: string) => {
    setBusyId(itemId);
    setFeedback(null);
    try {
      const res = await apiBuyStoreItem(token, itemId);
      onProfileUpdated(res.profile);
      audio.playCapture(true);
      setFeedback({ ok: true, text: res.message });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Satın alınamadı.' });
    } finally {
      setBusyId(null);
    }
  };

  const inventory = profile.inventory || [];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#263028] pb-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex h-10 items-center gap-1.5 border border-[#313d33] px-3 text-sm text-[#cbd5c8] hover:border-amber-500/60 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Geri</span>
          </button>
          <div>
            <h1 className="font-display text-3xl font-bold tracking-wide text-[#f2f4ef]">Mağaza</h1>
            <p className="text-xs text-[#95a491]">
              Sınırlı maçlarda kullanabileceğin özel asker, tank ve uçak destek paketleri
            </p>
          </div>
        </div>
        <div className="font-mono text-sm font-semibold tabular-nums text-amber-400">
          Bakiye: {profile.money} Para
        </div>
      </div>

      {feedback && (
        <div
          className={`mt-4 border px-4 py-2.5 text-sm ${
            feedback.ok
              ? 'border-emerald-500/50 bg-emerald-950/30 text-emerald-300'
              : 'border-red-500/50 bg-red-950/30 text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Owned Inventory */}
      {inventory.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-emerald-400">
            <Package className="h-4 w-4" />
            Envanterimdeki Paketler (Maçlarda 1 kez ücretsiz sevk edilir)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {inventory.map((inv) => {
              const entries = getPackEntries(inv);
              const firstUnit = entries[0] ? UNIT_MAP[entries[0].unitId] : undefined;
              const summary = entries
                .map((e) => `${e.quantity}x ${UNIT_MAP[e.unitId]?.name || e.unitId}`)
                .join(' · ');
              return (
                <div
                  key={inv.itemId}
                  className="flex items-center justify-between gap-2 border border-emerald-500/40 bg-[#121a14] p-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {firstUnit && <UnitSilhouette unit={firstUnit} size={36} />}
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[#eef1ec]">{inv.name}</div>
                      <div className="font-mono text-[11px] text-emerald-400 break-words">
                        {summary}
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] tabular-nums text-amber-300 shrink-0">
                    Kalan: {inv.remainingMatches} maç
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Store Catalog */}
      <section className="mt-8">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#dce5d9]">
          <ShoppingBag className="h-4 w-4 text-amber-400" />
          Aktif Paketler
        </h2>

        {loading ? (
          <p className="py-12 text-center text-sm text-[#8d9d89]">Mağaza yükleniyor...</p>
        ) : items.length === 0 ? (
          <div className="border border-[#2b352c] bg-[#121713] p-10 text-center text-sm text-[#95a491]">
            Şu anda mağazada eklenmiş paket bulunmuyor. Yönetim portalından yeni asker, tank ve jet paketleri eklendiğinde burada görünür.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const entries = getPackEntries(item);
              const alreadyOwned = inventory.some((i) => i.itemId === item.id);
              const affordable = profile.money >= item.price;
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between border border-[#2f3b31] bg-[#131914] p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-display text-2xl font-bold tracking-wide text-[#f2f4ef]">
                          {item.name}
                        </h3>
                        <p className="mt-0.5 font-mono text-[11px] text-amber-400">
                          {entries.length} çeşit ürün · {item.usesLimit} maç geçerli
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {entries.map((e) => {
                        const u = UNIT_MAP[e.unitId];
                        return (
                          <div
                            key={e.unitId}
                            className="flex items-center gap-1.5 border border-[#2a342c] bg-[#0e130f] px-2 py-1 text-[11px]"
                          >
                            {u && <UnitSilhouette unit={u} size={20} />}
                            <span className="font-mono font-semibold text-amber-300">{e.quantity}x</span>
                            <span className="text-[#dce5d9]">{u?.name || e.unitId}</span>
                          </div>
                        );
                      })}
                    </div>
                    {item.description && (
                      <p className="mt-2.5 text-xs leading-relaxed text-[#a8b6a4]">{item.description}</p>
                    )}
                    <p className="mt-2 text-[11px] text-[#7e8e7a]">
                      {item.usesLimit} maç sonunda envanterden otomatik silinir.
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[#263028] pt-3.5">
                    <span className="font-mono text-base font-bold tabular-nums text-amber-300">
                      {item.price} Para
                    </span>
                    <button
                      disabled={alreadyOwned || !affordable || busyId === item.id}
                      onClick={() => handleBuy(item.id)}
                      className={`px-4 py-2 text-xs font-semibold whitespace-nowrap ${
                        alreadyOwned
                          ? 'border border-emerald-500/40 bg-emerald-950/30 text-emerald-300 cursor-default'
                          : affordable
                            ? 'bg-amber-600 text-[#111510] hover:bg-amber-500'
                            : 'bg-[#222a23] text-[#7e8d7b] cursor-not-allowed'
                      }`}
                    >
                      {alreadyOwned ? 'Envanterde' : busyId === item.id ? 'Alınıyor...' : 'Satın Al'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export function AnnouncementsView({ onBack }: { onBack: () => void }) {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiGetAnnouncements()
      .then((list) => setAnnouncements(list))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex shrink-0 items-center gap-3 border-b border-[#263028] pb-3">
        <button
          onClick={onBack}
          className="flex h-9 items-center gap-1.5 border border-[#313d33] px-3 text-sm text-[#cbd5c8] hover:border-amber-500/60 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Geri</span>
        </button>
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-[#f2f4ef]">
            Duyurular
          </h1>
          <p className="text-xs text-[#95a491]">Yönetimden son güncellemeler ve harekât bildirileri</p>
        </div>
      </div>

      <div className="mt-4 space-y-3 pb-4">
        {loading ? (
          <p className="py-12 text-center text-sm text-[#8d9d89]">Duyurular yükleniyor...</p>
        ) : announcements.length === 0 ? (
          <div className="border border-[#2b352c] bg-[#121713] p-10 text-center text-sm text-[#95a491]">
            <Megaphone className="mx-auto mb-2 h-8 w-8 opacity-40" />
            Henüz yayınlanmış duyuru yok.
          </div>
        ) : (
          announcements.map((a) => (
            <article
              key={a.id}
              className={`border p-4 sm:p-5 ${
                a.priority === 'onemli'
                  ? 'border-amber-500/60 bg-[#1a1811]'
                  : 'border-[#2d382f] bg-[#131914]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {a.priority === 'onemli' && (
                    <span className="font-mono text-[11px] font-bold text-amber-400">ÖNEMLİ ·</span>
                  )}
                  <h2 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-[#f2f4ef]">
                    {a.title}
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-[#859581]">
                  {a.author} · {new Date(a.createdAt).toLocaleString('tr-TR')}
                  {a.updatedAt ? ' (Düzenlendi)' : ''}
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#cad3c6] whitespace-pre-wrap">
                {a.body}
              </p>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
