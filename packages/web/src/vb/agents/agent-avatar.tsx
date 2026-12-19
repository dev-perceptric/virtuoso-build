import { agentCardUtils } from './agent-card-utils';

export function AgentAvatar({
  seed,
  size = 40,
}: {
  seed: string;
  size?: number;
}) {
  const avatar = agentCardUtils.avatarPixels(seed);
  const cells = avatar.rows.flatMap((row, y) =>
    row.map((filled, x) => ({ x, y, filled })),
  );
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 8 8"
      shapeRendering="crispEdges"
      className="shrink-0 rounded-md bg-gray-2"
      aria-hidden="true"
    >
      {cells
        .filter((cell) => cell.filled)
        .map((cell) => (
          <rect
            key={`${cell.x}-${cell.y}`}
            x={cell.x}
            y={cell.y}
            width={1}
            height={1}
            fill={avatar.color}
          />
        ))}
      {avatar.eyeCols.map((x) => (
        <rect
          key={`eye-${x}`}
          x={x}
          y={avatar.eyeRow}
          width={1}
          height={1}
          fill="#ffffff"
        />
      ))}
    </svg>
  );
}
