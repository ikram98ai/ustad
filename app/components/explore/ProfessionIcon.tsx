import { IconType } from "react-icons";
import {
  FaBolt,
  FaBookOpen,
  FaCar,
  FaFaucetDrip,
  FaHammer,
  FaPaintRoller,
  FaScrewdriverWrench,
  FaSnowflake,
  FaUtensils,
} from "react-icons/fa6";

// Keyed by the titles in the Profession table; anything else gets the wrench.
const ICONS: Record<string, IconType> = {
  Electrician: FaBolt,
  Plumber: FaFaucetDrip,
  Mechanic: FaCar,
  Carpenter: FaHammer,
  Painter: FaPaintRoller,
  "AC Technician": FaSnowflake,
  Chef: FaUtensils,
  Tutor: FaBookOpen,
};

const ProfessionIcon = ({ title }: { title: string }) => {
  const Icon = ICONS[title] ?? FaScrewdriverWrench;
  return <Icon size={14} className="shrink-0" aria-hidden />;
};

export default ProfessionIcon;
