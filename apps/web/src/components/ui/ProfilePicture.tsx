import demoPicture from "../../assets/profile-picture-demo.png";

// Everyone shares this picture until people can upload their own.
// Decorative by default: the person's name is shown or announced next to it.
export default function ProfilePicture(props: { size?: number; alt?: string }) {
  const size = props.size ?? 44;

  return (
    <img
      className="profile-picture"
      src={demoPicture}
      width={size}
      height={size}
      alt={props.alt ?? ""}
    />
  );
}
