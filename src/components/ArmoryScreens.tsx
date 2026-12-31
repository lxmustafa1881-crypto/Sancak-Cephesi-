import { ArrowLeft, Check, Lock } from 'lucide-react';
import {
  COMMANDERS,
  SOLDIER_CLASSES,
  VEHICLES,
  type UserProfile,
} from '../game/data.ts';
import { CommanderEpaulette, UnitSilhouette } from './Insignia.tsx';

interface SharedProps {
  profile: UserProfile;
  busyId: string | null;
  feedback: string | null;
  onUnlock: (kind: 'commander' | 'soldier' | 'vehicle', id: string) => void;
  onEquip: (payload: { commanderId?: string; soldierId?: string; vehicleId?: string }) => void;
  onBack: () => void;
}

export function CommandersView({ profile, busyId, feedback, onUnlock, onEquip, onBack }: SharedProps) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <SectionHeader
        title="Komutanlar"
        subtitle="Açık olan komutanı seç veya maçlardan kazandığın para ile yeni komutanların kilidini aç."
        onBack={onBack}
        feedback={feedback}
      />

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {COMMANDERS.map((cmd) => {
          const unlocked = profile.unlockedCommanders.includes(cmd.id);
          const active = profile.selectedCommander === cmd.id;
          const affordable = profile.money >= cmd.unlockCost;
          return (
            <div
              key={cmd.id}
              className={`flex flex-col justify-between border p-5 transition-colors ${
                active
                  ? 'border-amber-400 bg-[#1a221b]'
                  : 'border-[#2c372e] bg-[#141a15] hover:border-[#465649]'
              }`}
            >
              <div className="flex items-start gap-4">
                <CommanderEpaulette stars={cmd.stars} accent={cmd.accentColor} />
                <div className="min-w-0">
                  <div className="text-xs text-[#9fb09a]">{cmd.rank}</div>
                  <h3 className="font-display text-2xl font-bold tracking-wide text-[#f2f4ef]">
                    {cmd.name}
                  </h3>
                  <p className="mt-1 text-xs text-[#bcc7b8]">{cmd.bonusLabel}</p>
                  <div className="mt-2 font-mono text-[11px] tabular-nums text-[#8e9e8a]">
                    Gelir ×{cmd.incomeMultiplier.toFixed(2)} · Hasar ×{cmd.damageMultiplier.toFixed(2)} · Can ×{cmd.hpMultiplier.toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="mt-5 border-t border-[#252f27] pt-3.5">
                {unlocked ? (
                  <button
                    onClick={() => onEquip({ commanderId: cmd.id })}
                    disabled={active || busyId === cmd.id}
                    className={`flex w-full items-center justify-center gap-2 py-2.5 text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/40'
                        : 'bg-[#253026] text-[#eef1ec] hover:bg-amber-600 hover:text-[#111510]'
                    }`}
                  >
                    {active ? (
                      <>
                        <Check className="h-4 w-4" />
                        <span>Seçili Komutan</span>
                      </>
                    ) : (
                      <span>Seç</span>
                    )}
                  </button>
                ) : (
                  <button
                    onClick={() => onUnlock('commander', cmd.id)}
                    disabled={!affordable || busyId === cmd.id}
                    className="flex w-full items-center justify-center gap-2 bg-amber-600 py-2.5 text-sm font-semibold text-[#111510] transition-colors hover:bg-amber-500 disabled:bg-[#232b24] disabled:text-[#7e8d7b]"
                  >
                    <Lock className="h-4 w-4" />
                    <span>{cmd.unlockCost} Para ile Aç</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function VehiclesView({ profile, busyId, feedback, onUnlock, onEquip, onBack }: SharedProps) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <SectionHeader
        title="Araçlar"
        subtitle="Tanklar, personel taşıyıcılar, uçaksavar araçları ve muharip savaş uçakları. MT-2, FVS, FVS-1 ve BZK-1 başlangıçta açıktır."
        onBack={onBack}
        feedback={feedback}
      />

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {VEHICLES.map((unit) => {
          const unlocked = profile.unlockedVehicles.includes(unit.id);
          const equipped = profile.selectedVehicles.includes(unit.id);
          const affordable = profile.money >= unit.unlockCost;
          return (
            <div
              key={unit.id}
              className={`flex flex-col justify-between border p-5 transition-colors ${
                equipped && unlocked
                  ? 'border-amber-400/70 bg-[#1a221b]'
                  : 'border-[#2c372e] bg-[#141a15] hover:border-[#465649]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#9fb09a]">{unit.roleLabel}</div>
                    <h3 className="font-display text-2xl font-bold tracking-wide text-[#f2f4ef]">
                      {unit.name}
                    </h3>
                  </div>
                  <div className="bg-[#0e130f] p-2">
                    <UnitSilhouette unit={unit} size={52} />
                  </div>
                </div>

                <div className="mt-3 space-y-1.5 text-xs text-[#bcc7b8]">
                  <div className="flex justify-between font-mono tabular-nums">
                    <span className="text-[#8e9e8a]">Can / Hasar</span>
                    <span className="text-[#eef1ec]">{unit.baseHpLabel} / {unit.damage}</span>
                  </div>
                  <div className="flex justify-between font-mono tabular-nums">
                    <span className="text-[#8e9e8a]">Maç İçi Ücret</span>
                    <span className="text-amber-400">{unit.deployCost} Para</span>
                  </div>
                  <div className="flex justify-between font-mono tabular-nums">
                    <span className="text-[#8e9e8a]">Tekrar Süresi</span>
                    <span className="text-sky-300">{unit.deployCooldown} sn</span>
                  </div>
                  <div className="pt-1 text-[#a9b7a4]">
                    Hedef: {unit.targetLabel}
                  </div>
                </div>
              </div>

              <div className="mt-5 border-t border-[#252f27] pt-3.5">
                {unlocked ? (
                  <button
                    onClick={() => onEquip({ vehicleId: unit.id })}
                    disabled={busyId === unit.id}
                    className={`flex w-full items-center justify-center gap-2 py-2.5 text-sm font-semibold transition-colors ${
                      equipped
                        ? 'border border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                        : 'bg-[#253026] text-[#eef1ec] hover:bg-amber-600 hover:text-[#111510]'
                    }`}
                  >
                    {equipped ? (
                      <>
                        <Check className="h-4 w-4" />
                        <span>Kullanıma Açık</span>
                      </>
                    ) : (
                      <span>Kuşan</span>
                    )}
                  </button>
                ) : (
                  <button
                    onClick={() => onUnlock('vehicle', unit.id)}
                    disabled={!affordable || busyId === unit.id}
                    className="flex w-full items-center justify-center gap-2 bg-amber-600 py-2.5 text-sm font-semibold text-[#111510] transition-colors hover:bg-amber-500 disabled:bg-[#232b24] disabled:text-[#7e8d7b]"
                  >
                    <Lock className="h-4 w-4" />
                    <span>{unit.unlockCost} Para ile Satın Al</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SoldiersView({ profile, busyId, feedback, onUnlock, onEquip, onBack }: SharedProps) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <SectionHeader
        title="Askeri Sınıflar"
        subtitle="Piyade, AntiTank ve AntiUçak başlangıçta açıktır. Diğer sınıfları satın alarak cephe kadrona ekleyebilirsin."
        onBack={onBack}
        feedback={feedback}
      />

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SOLDIER_CLASSES.map((unit) => {
          const unlocked = profile.unlockedSoldiers.includes(unit.id);
          const equipped = profile.selectedSoldiers.includes(unit.id);
          const affordable = profile.money >= unit.unlockCost;
          return (
            <div
              key={unit.id}
              className={`flex flex-col justify-between border p-5 transition-colors ${
                equipped && unlocked
                  ? 'border-amber-400/70 bg-[#1a221b]'
                  : 'border-[#2c372e] bg-[#141a15] hover:border-[#465649]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#9fb09a]">
                      <span>{unit.beretName}</span>
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full border border-white/25"
                        style={{ backgroundColor: unit.beretColor }}
                      />
                    </div>
                    <h3 className="font-display mt-0.5 text-2xl font-bold tracking-wide text-[#f2f4ef]">
                      {unit.name}
                    </h3>
                    <p className="text-xs text-[#95a491]">{unit.weapon}</p>
                  </div>
                  <div className="bg-[#0e130f] p-2">
                    <UnitSilhouette unit={unit} size={46} />
                  </div>
                </div>

                <div className="mt-4 space-y-1.5 text-xs text-[#bcc7b8]">
                  <div className="flex justify-between font-mono tabular-nums">
                    <span className="text-[#8e9e8a]">Can</span>
                    <span className="text-[#eef1ec]">{unit.baseHpLabel}</span>
                  </div>
                  <div className="flex justify-between font-mono tabular-nums">
                    <span className="text-[#8e9e8a]">Hasar</span>
                    <span className="text-[#eef1ec]">{unit.damage}</span>
                  </div>
                  <div className="flex justify-between font-mono tabular-nums">
                    <span className="text-[#8e9e8a]">Maç İçi Ücret</span>
                    <span className="text-amber-400">{unit.deployCost} Para</span>
                  </div>
                  <div className="flex justify-between font-mono tabular-nums">
                    <span className="text-[#8e9e8a]">Tekrar Süresi</span>
                    <span className="text-sky-300">{unit.deployCooldown} sn</span>
                  </div>
                  <div className="pt-1 text-[#a9b7a4]">
                    Hedef: {unit.targetLabel}
                  </div>
                </div>
              </div>

              <div className="mt-5 border-t border-[#252f27] pt-3.5">
                {unlocked ? (
                  <button
                    onClick={() => onEquip({ soldierId: unit.id })}
                    disabled={busyId === unit.id}
                    className={`flex w-full items-center justify-center gap-2 py-2.5 text-sm font-semibold transition-colors ${
                      equipped
                        ? 'border border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                        : 'bg-[#253026] text-[#eef1ec] hover:bg-amber-600 hover:text-[#111510]'
                    }`}
                  >
                    {equipped ? (
                      <>
                        <Check className="h-4 w-4" />
                        <span>Kullanıma Açık</span>
                      </>
                    ) : (
                      <span>Kuşan</span>
                    )}
                  </button>
                ) : (
                  <button
                    onClick={() => onUnlock('soldier', unit.id)}
                    disabled={!affordable || busyId === unit.id}
                    className="flex w-full items-center justify-center gap-2 bg-amber-600 py-2.5 text-sm font-semibold text-[#111510] transition-colors hover:bg-amber-500 disabled:bg-[#232b24] disabled:text-[#7e8d7b]"
                  >
                    <Lock className="h-4 w-4" />
                    <span>{unit.unlockCost} Para ile Satın Al</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SectionHeader({
  title,
  subtitle,
  onBack,
  feedback,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  feedback: string | null;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-[#263028] pb-5">
      <button
        onClick={onBack}
        className="flex w-fit items-center gap-2 text-sm text-[#9fb09a] transition-colors hover:text-amber-300"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Ana Menü</span>
      </button>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-4xl font-bold tracking-wide text-[#f2f4ef]">
            {title}
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#9fb09a]">{subtitle}</p>
        </div>
        {feedback && (
          <div className="border border-amber-500/40 bg-amber-950/35 px-3 py-1.5 text-xs text-amber-200">
            {feedback}
          </div>
        )}
      </div>
    </div>
  );
}
