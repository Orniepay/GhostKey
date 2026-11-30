import sceneImage from '../../assets/scenes/halloween-background.png'
import './Backdrop.css'

/**
 * The Halloween night scene, full-bleed and fixed behind the whole app.
 * Layers from back to front: painted scene, dark radial shade, twinkling stars,
 * drifting fog, and a very faint film grain. Every layer is decorative.
 * Calm mode does not render this component.
 */
export function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true" data-testid="backdrop">
      <img className="app__scene" src={sceneImage} alt="" />
      <div className="backdrop__shade" />
      <div className="backdrop__stars backdrop__stars--near" />
      <div className="backdrop__stars backdrop__stars--far" />
      <div className="backdrop__fog backdrop__fog--a" />
      <div className="backdrop__fog backdrop__fog--b" />
      <div className="backdrop__grain" />
    </div>
  )
}
