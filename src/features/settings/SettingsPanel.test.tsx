import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { SwitchMode } from '../../core/morse'
import { SAVE_FAILED_TEXT, SettingsPanel } from './SettingsPanel'

function setup(
  options: { calmMode?: boolean; switchMode?: SwitchMode; saveFailed?: boolean } = {},
) {
  const setCalmMode = vi.fn<(v: boolean) => void>()
  const setSwitchMode = vi.fn<(m: SwitchMode) => void>()
  const dismissSaveFailed = vi.fn<() => void>()
  render(
    <SettingsPanel
      calmMode={options.calmMode ?? false}
      switchMode={options.switchMode ?? 'one-switch'}
      setCalmMode={setCalmMode}
      setSwitchMode={setSwitchMode}
      saveFailed={options.saveFailed ?? false}
      dismissSaveFailed={dismissSaveFailed}
    />,
  )
  return { setCalmMode, setSwitchMode, dismissSaveFailed }
}

const calmButton = () => screen.getByRole('button', { name: 'Calm mode' })

describe('SettingsPanel', () => {
  it('names the calm toggle and reflects aria-pressed', () => {
    setup({ calmMode: false })
    expect(calmButton().getAttribute('aria-pressed')).toBe('false')
  })

  it('shows aria-pressed true when calm mode is on', () => {
    setup({ calmMode: true })
    expect(calmButton().getAttribute('aria-pressed')).toBe('true')
  })

  it('offers three named modes with exactly one selected', () => {
    setup({ switchMode: 'two-switch' })
    const radios = screen.getAllByRole('radio') as HTMLInputElement[]
    expect(radios).toHaveLength(3)
    expect(screen.getByRole('radio', { name: '1-switch' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: '3-switch' })).toBeTruthy()
    expect(radios.filter((r) => r.checked)).toHaveLength(1)
    expect((screen.getByRole('radio', { name: '2-switch' }) as HTMLInputElement).checked).toBe(true)
  })

  it('does not activate any control with Space', () => {
    const { setCalmMode, setSwitchMode } = setup()
    const radio = screen.getByRole('radio', { name: '3-switch' })
    for (const el of [calmButton(), radio]) {
      expect(fireEvent.keyDown(el, { key: ' ' })).toBe(false)
      expect(fireEvent.keyUp(el, { key: ' ' })).toBe(false)
    }
    expect(setCalmMode).not.toHaveBeenCalled()
    expect(setSwitchMode).not.toHaveBeenCalled()
  })

  it('activates the calm toggle with Enter once', () => {
    const { setCalmMode } = setup({ calmMode: false })
    fireEvent.keyDown(calmButton(), { key: 'Enter' })
    expect(setCalmMode).toHaveBeenCalledTimes(1)
    expect(setCalmMode).toHaveBeenCalledWith(true)
  })

  it('activates the calm toggle with a click', () => {
    const { setCalmMode } = setup({ calmMode: true })
    fireEvent.click(calmButton())
    expect(setCalmMode).toHaveBeenCalledWith(false)
  })

  it('chooses a mode with Enter or a click', () => {
    const { setSwitchMode } = setup()
    fireEvent.keyDown(screen.getByRole('radio', { name: '2-switch' }), { key: 'Enter' })
    expect(setSwitchMode).toHaveBeenLastCalledWith('two-switch')
    fireEvent.click(screen.getByRole('radio', { name: '3-switch' }))
    expect(setSwitchMode).toHaveBeenLastCalledWith('three-switch')
    expect(setSwitchMode).toHaveBeenCalledTimes(2)
  })

  it('shows no message while saveFailed is false', () => {
    setup()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows an announced, dismissable message while saveFailed is true', () => {
    const { dismissSaveFailed } = setup({ saveFailed: true })
    expect(screen.getByRole('alert').textContent).toContain(SAVE_FAILED_TEXT)
    const dismiss = screen.getByRole('button', { name: 'Dismiss message' })
    expect(fireEvent.keyDown(dismiss, { key: ' ' })).toBe(false)
    expect(dismissSaveFailed).not.toHaveBeenCalled()
    fireEvent.click(dismiss)
    expect(dismissSaveFailed).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(dismiss, { key: 'Enter' })
    expect(dismissSaveFailed).toHaveBeenCalledTimes(2)
  })
})
