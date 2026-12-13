import Icon from '../../components/Icon'
import type { InputStatus, OutputStatus } from '../dmx/useDmx'
import type { OutputSettings } from '../store'

interface Props {
  settings: OutputSettings
  status: OutputStatus
  input: InputStatus
  onSettings: (patch: Partial<OutputSettings>) => void
}

function Switch({
  checked,
  onChange,
  label,
  hint,
  danger,
  disabled,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  hint?: string
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <div className="switch-row">
      <button
        className={`switch${checked ? ' on' : ''}${danger ? ' danger' : ''}`}
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        style={disabled ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
      >
        <span />
      </button>
      <span className="switch-label">
        <strong>{label}</strong>
        {hint && <span>{hint}</span>}
      </span>
    </div>
  )
}

export default function OutputPanel({ settings, status, input, onSettings }: Props) {
  const master = Math.round(settings.master * 100)
  return (
    <>
      <div className="panel-head">
        <Icon name="beam" size={14} />
        Salida
      </div>

      <div className="settings">
        {!status.supported && (
          <div className="warn-box">
            <Icon name="info" size={15} />
            <span>
              Art-Net necesita la app de escritorio. En el navegador puedes editar el proyecto y ver el monitor, pero no
              enviar DMX.
            </span>
          </div>
        )}

        <Switch
          checked={settings.enabled}
          onChange={(enabled) => onSettings({ enabled })}
          label="Art-Net"
          hint={status.running ? 'Enviando DMX por UDP 6454' : 'Salida desactivada'}
          disabled={!status.supported}
        />

        {status.error && status.supported && <div className="error-box">{status.error}</div>}

        <div className="field">
          <label htmlFor="dmx-target">Destino</label>
          <div className="row">
            <input
              id="dmx-target"
              className="input"
              value={settings.target}
              spellCheck={false}
              placeholder="192.168.1.50"
              onChange={(e) => onSettings({ target: e.target.value })}
            />
          </div>
          <Switch
            checked={settings.broadcast}
            onChange={(broadcast) => onSettings({ broadcast })}
            label="Difusión"
            hint="Envía a toda la red local"
          />
        </div>

        <div className="field">
          <label htmlFor="dmx-fps">Refresco</label>
          <select
            id="dmx-fps"
            className="input"
            value={settings.fps}
            onChange={(e) => onSettings({ fps: Number(e.target.value) })}
          >
            <option value={25}>25 fps</option>
            <option value={30}>30 fps</option>
            <option value={40}>40 fps</option>
            <option value={50}>50 fps</option>
          </select>
        </div>

        <div className="field">
          <div className="label">
            Grand master <strong style={{ color: 'var(--text)' }}>{master}%</strong>
          </div>
          <input
            className="slider"
            type="range"
            min={0}
            max={100}
            step={1}
            value={master}
            style={{ ['--pct' as string]: `${master}%` }}
            onChange={(e) => onSettings({ master: Number(e.target.value) / 100 })}
          />
        </div>

        <Switch
          checked={settings.blackout}
          onChange={(blackout) => onSettings({ blackout })}
          label="Blackout"
          hint="Pone todos los canales a 0"
          danger
        />

        <Switch
          checked={settings.test}
          onChange={(test) => onSettings({ test })}
          label="Patrón de prueba"
          hint="Recorre intensidad y color"
        />

        <Switch
          checked={settings.listen}
          onChange={(listen) => onSettings({ listen })}
          label="Escuchar Art-Net"
          hint={input.supported ? (settings.listen ? `Recibidos ${input.received} paquetes` : 'Ver tráfico de QLC+ u otra consola') : 'Solo escritorio'}
          disabled={!input.supported}
        />

        {input.error && <div className="error-box">{input.error}</div>}

        <div className="stats">
          <div className="stat">
            <b>{status.stats?.packets ?? 0}</b>
            <span>paquetes</span>
          </div>
          <div className="stat">
            <b>{status.stats?.errors ?? 0}</b>
            <span>errores</span>
          </div>
        </div>

        <p className="note">
          <strong>Art-Net</strong> envía un universo de 512 canales por datagrama UDP al puerto 6454. Cada luminaria usa
          el universo y la dirección de la columna izquierda.
        </p>
      </div>
    </>
  )
}
