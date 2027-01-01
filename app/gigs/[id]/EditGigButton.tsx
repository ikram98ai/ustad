import { Pencil2Icon } from "@radix-ui/react-icons";
import { Button } from "@radix-ui/themes";
import Link from "next/link";

const EditGigButton = ({ gigId }: { gigId: string }) => {
  return (
    <Button asChild>
      <Link href={`/gigs/edit/${gigId}`}>
        <Pencil2Icon />
        Edit gig
      </Link>
    </Button>
  );
};

export default EditGigButton;
