import PanelAcciones from '@/components/PanelAcciones';
import Monitoreo from '@/components/Monitoreo';

export default function Pagina() { return <PanelAcciones modo="supervisor" extra={<Monitoreo />} />; }
