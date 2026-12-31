import { useState } from 'react';
import { ArrowLeft, Bot, Crosshair, Lock, Shield, Users } from 'lucide-react';
import {
  ATTACKER_HQ_MAX_HP,
  BOT_DIFFICULTIES,
  COMMANDERS,
  MAPS,
  MAX_ATTACKER_POWER,
  type BotDifficulty,
  type MapId,
  type RoomSummary,
  type Side,
  type UserProfile,
} from '../game/data.ts';
import { CommanderEpaulette } from './Insignia.tsx';

interface PlayFlowProps {
  profile: UserProfile;
  openRooms: RoomSummary[];
  waitingRoomCode: string | null;
  roomError: string | null;
  onUnlockCommander: (id: string) => void;
  onStartBotMatch: (mapId: MapId, commanderId: string, side: Side, botDifficulty: BotDifficulty) => void;
  onCreateRoom: (mapId: MapId, commanderId: string, side: Side, botDifficulty: BotDifficulty) => void;
  onJoinRoom: (code: string, commanderId: string) => void;
  onStartWaitingWithBot: () => void;
  onCancelRoom: () => void;
  onRefreshRooms: () => void;
  onBack: () => void;
}

export function PlayFlow({
  profile,
  openRooms,
  waitingRoomCode,
  roomError,
  onUnlockCommander,
  onStartBotMatch,
  onCreateRoom,
  onJoinRoom,
  onStartWaitingWithBot,
  onCancelRoom,
  onRefreshRooms,
  onBack,
}: PlayFlowProps) {
  const [step, setStep] = useState<'map' | 'commander' | 'side'>('map');
  const [mapId, setMapId] = useState<MapId>('kuzey_irak');
  const [commanderId, setCommanderId] = useState<string>(profile.selectedCommander || 'mehmet');
  const [side, setSide] = useState<Side>('saldiran');
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('orta');
  const [joinCode, setJoinCode] = useState('');

  if (waitingRoomCode) {
    const diffName = BOT_DIFFICULTIES.find((d) => d.id === botDifficulty)?.name ?? 'Orta';
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col items-center px-4 py-16 text-center">
        <p className="font-mono text-xs tracking-[0.22em] text-amber-400 uppercase">
          Oda Hazır
        </p>
        <h2 className="font-display mt-2 text-4xl font-bold tracking-wide text-[#f2f4ef]">
          Arkadaşın Bekleniyor
        </h2>
        <p className="mt-2 text-sm text-[#a8b6a3]">
          Aşağıdaki oda kodunu arkadaşına ver. Katıldığında maç otomatik başlayacak.
        </p>

        <div className="mt-6 border border-amber-500/60 bg-[#141a15] px-8 py-5 font-mono text-4xl font-semibold tracking-[0.3em] text-amber-300">
          {waitingRoomCode}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-xs text-[#9fb09a]">
          <span>Tarafın: {side === 'saldiran' ? 'Saldıran' : 'Savunan'}</span>
          <span aria-hidden="true">·</span>
          <span>Bot Seviyesi: {diffName}</span>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={onStartWaitingWithBot}
            className="bg-amber-600 px-6 py-3 text-sm font-semibold text-[#111510] hover:bg-amber-500"
          >
            {diffName} Bot ile Başla
          </button>
          <button
            onClick={onCancelRoom}
            className="border border-[#334036] px-5 py-3 text-sm text-[#cbd5c8] hover:bg-[#1e261f]"
          >
            Odayı Kapat
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#263028] pb-5">
        <div>
          <button
            onClick={() => {
              if (step === 'map') onBack();
              else if (step === 'commander') setStep('map');
              else setStep('commander');
            }}
            className="mb-2 flex items-center gap-2 text-sm text-[#9fb09a] transition-colors hover:text-amber-300"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{step === 'map' ? 'Ana Menü' : 'Önceki Adım'}</span>
          </button>
          <h2 className="font-display text-4xl font-bold tracking-wide text-[#f2f4ef]">
            {step === 'map' && '1. Harita Seçimi'}
            {step === 'commander' && '2. Komutan Seçimi'}
            {step === 'side' && '3. Taraf, Bot Zorluğu ve Oda'}
          </h2>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs text-[#9fb09a]">
          <span className={step === 'map' ? 'text-amber-400 font-semibold' : ''}>Harita</span>
          <span>/</span>
          <span className={step === 'commander' ? 'text-amber-400 font-semibold' : ''}>Komutan</span>
          <span>/</span>
          <span className={step === 'side' ? 'text-amber-400 font-semibold' : ''}>Taraf & Oda</span>
        </div>
      </div>

      {/* Step 1: Map Selection */}
      {step === 'map' && (
        <div className="mt-6">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {MAPS.map((m) => {
              const selected = mapId === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => {
                    setMapId(m.id);
                    setStep('commander');
                  }}
                  className={`group relative overflow-hidden border text-left transition-colors ${
                    selected
                      ? 'border-amber-400'
                      : 'border-[#2e3930] hover:border-amber-500/70'
                  }`}
                >
                  <div className="relative h-52 w-full overflow-hidden bg-[#1a201b]">
                    <img
                      src={m.previewImage}
                      alt={m.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
                    <div className="absolute right-4 bottom-3 left-4">
                      <div className="font-mono text-[11px] text-amber-300">{m.terrain} · 5 Sıralı Sektör</div>
                      <h3 className="font-display text-3xl font-bold tracking-wide text-white">
                        {m.name}
                      </h3>
                    </div>
                  </div>
                  <div className="bg-[#141a15] p-4">
                    <p className="text-xs leading-relaxed text-[#a9b7a4]">{m.description}</p>
                    <div className="mt-3 text-xs font-semibold text-amber-400">
                      Bu Haritayı Seç →
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Step 2: Commander Selection */}
      {step === 'commander' && (
        <div className="mt-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {COMMANDERS.map((cmd) => {
              const unlocked = profile.unlockedCommanders.includes(cmd.id);
              const selected = commanderId === cmd.id && unlocked;
              const affordable = profile.money >= cmd.unlockCost;
              return (
                <div
                  key={cmd.id}
                  className={`flex flex-col justify-between border p-4 transition-colors ${
                    selected
                      ? 'border-amber-400 bg-[#1a221b]'
                      : 'border-[#2c372e] bg-[#141a15]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <CommanderEpaulette stars={cmd.stars} accent={cmd.accentColor} />
                    <div>
                      <div className="text-xs text-[#9fb09a]">{cmd.rank}</div>
                      <h3 className="font-display text-2xl font-bold text-[#f2f4ef]">
                        {cmd.name}
                      </h3>
                      <p className="mt-1 text-xs text-[#b5c2b0]">{cmd.bonusLabel}</p>
                    </div>
                  </div>

                  <div className="mt-4">
                    {unlocked ? (
                      <button
                        onClick={() => {
                          setCommanderId(cmd.id);
                          setStep('side');
                        }}
                        className="w-full bg-amber-600 py-2 text-xs font-semibold text-[#111510] hover:bg-amber-500"
                      >
                        Seç ve Devam Et
                      </button>
                    ) : (
                      <button
                        onClick={() => onUnlockCommander(cmd.id)}
                        disabled={!affordable}
                        className="flex w-full items-center justify-center gap-1.5 border border-[#323e34] bg-[#1b221c] py-2 text-xs font-semibold text-amber-300 disabled:text-[#748371]"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span>{cmd.unlockCost} Para</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Step 3: Side, Bot Difficulty & Multiplayer Room Setup */}
      {step === 'side' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="border border-[#2d382f] bg-[#141a15] p-6">
            <h3 className="font-display text-2xl font-bold tracking-wide text-[#f2f4ef]">
              Tarafını Seç
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                onClick={() => setSide('saldiran')}
                className={`border p-4 text-left transition-colors ${
                  side === 'saldiran'
                    ? 'border-amber-400 bg-[#20271e]'
                    : 'border-[#2f3b31] bg-[#101511] hover:border-[#4b5b4d]'
                }`}
              >
                <div className="flex items-center gap-2 text-amber-400">
                  <Crosshair className="h-4 w-4" />
                  <span className="font-semibold text-sm">Saldıran Taraf</span>
                </div>
                <p className="mt-2 text-xs text-[#aab8a5]">
                  {MAX_ATTACKER_POWER} güç ve {ATTACKER_HQ_MAX_HP} canlı karargah. 5 sektörü sırayla ele geçirip 15 sn koruyarak kalıcı kilitle.
                </p>
              </button>

              <button
                onClick={() => setSide('savunan')}
                className={`border p-4 text-left transition-colors ${
                  side === 'savunan'
                    ? 'border-sky-400 bg-[#192329]'
                    : 'border-[#2f3b31] bg-[#101511] hover:border-[#4b5b4d]'
                }`}
              >
                <div className="flex items-center gap-2 text-sky-400">
                  <Shield className="h-4 w-4" />
                  <span className="font-semibold text-sm">Savunan Taraf</span>
                </div>
                <p className="mt-2 text-xs text-[#aab8a5]">
                  Karşında saldırı botu olur. Önce 1. sektörü koru; istersen saldırı karargahını 30 sn işgal et!
                </p>
              </button>
            </div>

            {/* Bot Difficulty Selector (Kolay / Orta / Zor) */}
            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between text-xs text-[#9fb09a]">
                <span>Bot Zorluk Seviyesi</span>
                <span>Karşı taraf: {side === 'saldiran' ? 'Savunma Botu' : 'Saldırı Botu'}</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {BOT_DIFFICULTIES.map((d) => {
                  const active = botDifficulty === d.id;
                  return (
                    <button
                      key={d.id}
                      onClick={() => setBotDifficulty(d.id)}
                      className={`border py-2.5 text-center text-sm font-semibold transition-colors ${
                        active
                          ? 'border-amber-400 bg-amber-600/20 text-amber-300'
                          : 'border-[#2f3b31] bg-[#101511] text-[#b4c2b0] hover:border-[#4f6052]'
                      }`}
                    >
                      {d.name}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-[#8f9f8b]">
                {BOT_DIFFICULTIES.find((d) => d.id === botDifficulty)?.desc}
              </p>
            </div>

            <div className="mt-6 space-y-3">
              <button
                onClick={() => onStartBotMatch(mapId, commanderId, side, botDifficulty)}
                className="flex w-full items-center justify-center gap-2 bg-amber-600 py-3.5 text-sm font-semibold text-[#111510] transition-colors hover:bg-amber-500"
              >
                <Bot className="h-4 w-4" />
                <span>
                  {BOT_DIFFICULTIES.find((d) => d.id === botDifficulty)?.name} Bota Karşı Başla
                </span>
              </button>

              <button
                onClick={() => onCreateRoom(mapId, commanderId, side, botDifficulty)}
                className="flex w-full items-center justify-center gap-2 border border-amber-500/60 bg-[#1a221b] py-3 text-sm font-semibold text-amber-300 transition-colors hover:bg-[#232e24]"
              >
                <Users className="h-4 w-4" />
                <span>Arkadaşın İçin 2 Kişilik Oda Kur</span>
              </button>
            </div>
          </div>

          {/* Join Friend Room */}
          <div className="border border-[#2d382f] bg-[#141a15] p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold tracking-wide text-[#f2f4ef]">
                Odaya Katıl
              </h3>
              <button
                onClick={onRefreshRooms}
                className="text-xs text-amber-400 hover:text-amber-300"
              >
                Yenile
              </button>
            </div>

            <div className="mt-4 flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={5}
                placeholder="ODA KODU (Örn: A7K2M)"
                className="flex-1 border border-[#303c32] bg-[#0c100d] px-3.5 py-2.5 font-mono text-sm uppercase tracking-widest text-white outline-none focus:border-amber-500"
              />
              <button
                onClick={() => onJoinRoom(joinCode, commanderId)}
                disabled={joinCode.trim().length < 4}
                className="bg-[#28352a] px-5 py-2.5 text-sm font-semibold text-[#eef1ec] transition-colors hover:bg-amber-600 hover:text-[#111510] disabled:opacity-50"
              >
                Katıl
              </button>
            </div>

            {roomError && (
              <p className="mt-3 text-xs text-red-400">{roomError}</p>
            )}

            <div className="mt-6">
              <div className="mb-2 text-xs text-[#8f9f8b]">Açık Odalar ({openRooms.length})</div>
              {openRooms.length === 0 ? (
                <div className="border border-[#242e26] bg-[#101410] p-4 text-xs text-[#879583]">
                  Şu an bekleyen oda yok. Sol taraftan oda kurup kodunu arkadaşına gönderebilirsin.
                </div>
              ) : (
                <div className="space-y-2">
                  {openRooms.map((r) => (
                    <div
                      key={r.code}
                      className="flex items-center justify-between border border-[#2a342c] bg-[#101410] px-4 py-3"
                    >
                      <div>
                        <div className="font-mono text-sm font-semibold text-amber-300">
                          {r.code} · {r.hostName}
                        </div>
                        <div className="text-xs text-[#95a491]">
                          Açık taraf: {r.openSide === 'saldiran' ? 'Saldıran' : 'Savunan'}
                        </div>
                      </div>
                      <button
                        onClick={() => onJoinRoom(r.code, commanderId)}
                        className="bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-[#111510] hover:bg-amber-500"
                      >
                        Katıl
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-6 border-t border-[#263028] pt-4 text-xs leading-relaxed text-[#9fb09a]">
              <p className="font-semibold text-[#e2e9df]">Güncel Maç Kuralları</p>
              <ul className="mt-1.5 space-y-1 text-[#8f9f8b]">
                <li>• Asker imhası: +75 Para · Tank sınıfı araç: +100 Para · Uçak: +200 Para</li>
                <li>• Tüm savaş uçakları maç içinde 1000 Para</li>
                <li>• 5 sıralı sektör: boşta 15 sn, çatışmada 20 sn, ele geçince 15 sn koruma</li>
                <li>• İlk sektör alınana kadar Saldıran Karargahı ({ATTACKER_HQ_MAX_HP} Can) 30 sn işgal edilebilir</li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
