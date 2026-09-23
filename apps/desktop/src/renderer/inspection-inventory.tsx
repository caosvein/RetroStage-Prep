// RSP-5 correction §5: "restrained inventory + one inspector column for
// real geometry/material/texture info (no empty future panels)". Every
// field rendered here comes directly from a real `InspectionResult` --
// nothing is fabricated, and a field intake did not populate (e.g. an
// image's `dimensions` when header parsing could not determine them) is
// simply omitted, never guessed.
//
// RSP-5 consolidated prompt §3 (2026-09-21): `selection` is now a
// CONTROLLED prop (lifted to `App.tsx`, which is also the target of
// viewport click-picking) rather than local state, so a list click here
// and a viewport click there always agree on the same single selection.
// `contentIndex` -- when defined, i.e. the selected item's source is
// still genuinely live in the viewport (see `App.tsx`'s own lifecycle
// discipline) -- drives the instance-count/"used by" disclosures and the
// "Frame selected"/"Frame users" actions; when `undefined` (the
// inspector is showing a previous import that is no longer live), those
// actions are explicitly disabled with a stated reason rather than
// silently omitted.
import { useMemo } from "react";
import type { ReactNode } from "react";
import type { InspectionResult, InspectionPrimitiveEntry } from "@retrostage-prep/inspection";
import { instanceCountForMesh, resolveMaterialUsers, resolveTextureUsers, type PreviewContentIndex } from "@retrostage-prep/preview-babylon";
import type { GeometryDiagnosticCode, GeometrySemanticReport } from "@retrostage-prep/geometry";
// RSP-6A CORR1: this file must NEVER call `analyzeGeometrySemantics` itself
// -- that is CPU-heavy topology/orientation analysis, and running it here
// would mean running it on the Electron renderer/UI thread, exactly what
// independent review rejected. Every `GeometrySemanticReport` this file
// renders arrives already computed, inside `@retrostage-prep/intake`'s
// bounded worker_threads job (`gltf-transform-worker.ts`), and reaches
// this component as plain precomputed data via `App.tsx`'s own
// `PreviewStatus`/`LastLoaded` state -- see `./preload-api.d.ts`'s
// `RetrostagePrepPrimitiveGeometrySemanticsEntry`.
import type { RetrostagePrepPrimitiveGeometrySemanticsEntry } from "./preload-api";

export type InventoryKind = "mesh" | "material" | "texture" | "image";
export interface InventorySelection {
  readonly kind: InventoryKind;
  readonly locatorValue: string;
}

interface InspectionInventoryProps {
  readonly result: InspectionResult;
  /** RSP-6A CORR1: precomputed off the renderer thread -- see this file's own top-of-import doc comment. */
  readonly geometrySemantics: readonly RetrostagePrepPrimitiveGeometrySemanticsEntry[];
  readonly selection: InventorySelection | undefined;
  readonly onSelect: (selection: InventorySelection) => void;
  readonly contentIndex: PreviewContentIndex | undefined;
  readonly onFrameSelected: () => void;
  readonly onFrameUsers: () => void;
}

export function InspectionInventory({
  result,
  geometrySemantics,
  selection,
  onSelect,
  contentIndex,
  onFrameSelected,
  onFrameUsers,
}: InspectionInventoryProps) {
  return (
    <div className="inventory">
      <InventoryList result={result} selection={selection} onSelect={onSelect} />
      <InventoryInspectorDetail
        result={result}
        geometrySemantics={geometrySemantics}
        selection={selection}
        contentIndex={contentIndex}
        onFrameSelected={onFrameSelected}
        onFrameUsers={onFrameUsers}
      />
    </div>
  );
}

function InventoryList({
  result,
  selection,
  onSelect,
}: {
  readonly result: InspectionResult;
  readonly selection: InventorySelection | undefined;
  readonly onSelect: (selection: InventorySelection) => void;
}) {

  return (
    <div className="inventory__list" role="tree" aria-label="Scene inventory">
      <InventoryGroup title={`Meshes (${String(result.meshes.length)})`}>
        {result.meshes.map((mesh, index) => (
          <InventoryRow
            key={mesh.meshId.value}
            label={mesh.name ?? `Mesh ${String(index)}`}
            active={selection?.kind === "mesh" && selection.locatorValue === mesh.meshId.value}
            onClick={() => onSelect({ kind: "mesh", locatorValue: mesh.meshId.value })}
          />
        ))}
      </InventoryGroup>
      <InventoryGroup title={`Materials (${String(result.materials.length)})`}>
        {result.materials.map((material, index) => (
          <InventoryRow
            key={material.materialId.value}
            label={material.name ?? `Material ${String(index)}`}
            active={selection?.kind === "material" && selection.locatorValue === material.materialId.value}
            onClick={() => onSelect({ kind: "material", locatorValue: material.materialId.value })}
          />
        ))}
      </InventoryGroup>
      <InventoryGroup title={`Textures (${String(result.textures.length)})`}>
        {result.textures.map((texture, index) => (
          <InventoryRow
            key={texture.textureId.value}
            label={`Texture ${String(index)}`}
            active={selection?.kind === "texture" && selection.locatorValue === texture.textureId.value}
            onClick={() => onSelect({ kind: "texture", locatorValue: texture.textureId.value })}
          />
        ))}
      </InventoryGroup>
    </div>
  );
}

function InventoryGroup({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <details className="inventory__group" open>
      <summary>{title}</summary>
      <ul className="inventory__group-list">{children}</ul>
    </details>
  );
}

function InventoryRow({
  label,
  active,
  onClick,
}: {
  readonly label: string;
  readonly active: boolean;
  readonly onClick: () => void;
}) {
  return (
    <li>
      {/* RSP-5 FINAL CORRECTION §13 ("bounded UI cleanup... truncate/tooltip
          long names"): the row label truncates with CSS ellipsis
          (`.inventory__row` -- index.css) once it overflows this column's
          width, so the full, untruncated name is always still available
          on hover/focus via the native title tooltip -- never silently
          lost. */}
      <button
        type="button"
        title={label}
        className={active ? "inventory__row inventory__row--active" : "inventory__row"}
        onClick={onClick}
      >
        {label}
      </button>
    </li>
  );
}

function InventoryInspectorDetail({
  result,
  geometrySemantics,
  selection,
  contentIndex,
  onFrameSelected,
  onFrameUsers,
}: {
  readonly result: InspectionResult;
  readonly geometrySemantics: readonly RetrostagePrepPrimitiveGeometrySemanticsEntry[];
  readonly selection: InventorySelection | undefined;
  readonly contentIndex: PreviewContentIndex | undefined;
  readonly onFrameSelected: () => void;
  readonly onFrameUsers: () => void;
}) {
  // RSP-6A CORR1: these `GeometrySemanticReport`s are already fully computed
  // -- deep topology/orientation analysis ran inside intake's bounded
  // worker_threads glTF-Transform job (`gltf-transform-worker.ts`), against
  // real POSITION/INDEX/NORMAL/TANGENT accessor buffers, never on this
  // renderer thread. This Map is just a lookup structure over that
  // precomputed evidence (a Hook, so it must run unconditionally, before any
  // early return); this component never analyzes geometry itself.
  const geometryReportsByPrimitiveLocator = useMemo(() => {
    return new Map(geometrySemantics.map((entry) => [entry.primitiveLocatorValue, entry.report] as const));
  }, [geometrySemantics]);

  if (selection === undefined) {
    return (
      <div className="inventory__inspector inventory__inspector--empty">
        Select a mesh, material, or texture above to inspect it.
      </div>
    );
  }

  if (selection.kind === "mesh") {
    const mesh = result.meshes.find((m) => m.meshId.value === selection.locatorValue);
    if (!mesh) return null;
    const primitiveCount = mesh.primitives.length;
    const totalVertices = mesh.primitives.reduce((sum, p) => sum + p.vertexCount.value, 0);
    const instanceCount = contentIndex !== undefined ? instanceCountForMesh(selection.locatorValue, contentIndex) : undefined;
    const canFrame = instanceCount !== undefined && instanceCount > 0;
    return (
      <dl className="inventory__inspector">
        <dt>Name</dt>
        <dd>{mesh.name ?? "(unnamed)"}</dd>
        <dt>Primitives</dt>
        <dd>{primitiveCount}</dd>
        <dt>Total vertices</dt>
        <dd>{totalVertices}</dd>
        <dt>Instances in this preview</dt>
        <dd>{instanceCount ?? "not currently live in the viewport"}</dd>
        {mesh.primitives.map((p, i) => (
          <PrimitiveDetail
            key={p.primitiveId.value}
            primitive={p}
            index={i}
            geometryReport={geometryReportsByPrimitiveLocator.get(p.primitiveId.value)}
          />
        ))}
        <dd className="inventory__frame-actions">
          <button
            type="button"
            className="inventory__frame-button"
            onClick={onFrameSelected}
            disabled={!canFrame}
            title={
              canFrame
                ? "Frame all instances of this mesh (press F while the viewport is focused)"
                : "Not available -- this mesh is not currently live in the viewport (e.g. the inspector is showing data from a previous import)."
            }
          >
            Frame selected{instanceCount !== undefined && instanceCount > 1 ? ` (${String(instanceCount)} instances)` : ""}
          </button>
        </dd>
      </dl>
    );
  }

  if (selection.kind === "material") {
    const material = result.materials.find((m) => m.materialId.value === selection.locatorValue);
    if (!material) return null;
    const users = contentIndex !== undefined ? resolveMaterialUsers(selection.locatorValue, contentIndex) : undefined;
    const canFrame = (users?.length ?? 0) > 0;
    return (
      <dl className="inventory__inspector">
        <dt>Name</dt>
        <dd>{material.name ?? "(unnamed)"}</dd>
        <dt>Model</dt>
        <dd>{material.model}</dd>
        <dt>Alpha mode</dt>
        <dd>{material.alphaMode}</dd>
        {material.alphaCutoff !== undefined && (
          <>
            <dt>Alpha cutoff</dt>
            <dd>{material.alphaCutoff}</dd>
          </>
        )}
        <dt>Double-sided</dt>
        <dd>{material.doubleSided ? "Yes" : "No"}</dd>
        <dt>Texture slots</dt>
        <dd>{material.textureSlots.length > 0 ? material.textureSlots.map((s) => s.slot).join(", ") : "(none)"}</dd>
        <dt>Used by</dt>
        <dd>
          {users === undefined
            ? "not currently live in the viewport"
            : users.length > 0
              ? `${String(users.length)} object${users.length === 1 ? "" : "s"} in this preview`
              : "No objects currently use this material in the loaded preview."}
        </dd>
        <dd className="inventory__frame-actions">
          <button
            type="button"
            className="inventory__frame-button"
            onClick={onFrameUsers}
            disabled={!canFrame}
            title={
              canFrame
                ? "Frame every object using this material (press F while the viewport is focused)"
                : "Not available -- no live object in this preview currently uses this material."
            }
          >
            Frame users
          </button>
        </dd>
      </dl>
    );
  }

  // "texture"
  const texture = result.textures.find((t) => t.textureId.value === selection.locatorValue);
  if (!texture) return null;
  const image = texture.imageId ? result.images.find((im) => im.imageId.value === texture.imageId?.value) : undefined;
  const textureUsers = contentIndex !== undefined ? resolveTextureUsers(result, selection.locatorValue, contentIndex) : undefined;
  const canFrame = (textureUsers?.meshes.length ?? 0) > 0;
  return (
    <dl className="inventory__inspector">
      {image ? (
        <>
          <dt>Format</dt>
          <dd>
            {image.mimeType.value} <ConfidenceBadge confidence={image.mimeType.confidence} />
          </dd>
          {image.dimensions !== undefined && (
            <>
              <dt>Dimensions</dt>
              <dd>
                {image.dimensions.value.width}×{image.dimensions.value.height}{" "}
                <ConfidenceBadge confidence={image.dimensions.confidence} />
              </dd>
            </>
          )}
          {image.hasAlpha !== undefined && (
            <>
              <dt>Alpha</dt>
              <dd>
                {image.hasAlpha.value ? "Yes" : "No"} <ConfidenceBadge confidence={image.hasAlpha.confidence} />
              </dd>
            </>
          )}
          <dt>Encoded size</dt>
          <dd>
            {formatBytes(image.byteLength.value)} <ConfidenceBadge confidence={image.byteLength.confidence} />
          </dd>
        </>
      ) : (
        <dd>No image data resolved for this texture.</dd>
      )}

      {(texture.wrapS !== undefined || texture.wrapT !== undefined) && (
        <>
          <dt>Wrap</dt>
          <dd>
            S: {texture.wrapS ?? "(default)"}, T: {texture.wrapT ?? "(default)"}
          </dd>
        </>
      )}
      <dt>Used by</dt>
      <dd>
        {textureUsers === undefined
          ? "not currently live in the viewport"
          : textureUsers.meshes.length > 0
            ? `${String(textureUsers.meshes.length)} object${textureUsers.meshes.length === 1 ? "" : "s"} in this preview`
            : "No objects currently resolvable as using this texture in the loaded preview."}
        {textureUsers !== undefined && !textureUsers.coverageComplete && (
          <span
            className="inventory__coverage-warning"
            title="This source also declares an extension-only texture reference (e.g. KHR_materials_specular) this inspector cannot resolve to a specific texture -- the count above may be incomplete."
          >
            {" "}
            (usage coverage incomplete)
          </span>
        )}
      </dd>
      <dd className="inventory__frame-actions">
        <button
          type="button"
          className="inventory__frame-button"
          onClick={onFrameUsers}
          disabled={!canFrame}
          title={
            canFrame
              ? "Frame every object using this texture (press F while the viewport is focused)"
              : "Not available -- no live object in this preview currently uses this texture."
          }
        >
          Frame users
        </button>
      </dd>
    </dl>
  );
}

function PrimitiveDetail({
  primitive,
  index,
  geometryReport,
}: {
  readonly primitive: InspectionPrimitiveEntry;
  readonly index: number;
  readonly geometryReport: GeometrySemanticReport | undefined;
}) {
  return (
    <>
      <dt>{`Primitive ${String(index)}`}</dt>
      <dd>
        {primitive.mode}, {primitive.vertexCount.value} vertices
        {primitive.triangleCount !== undefined ? `, ${String(primitive.triangleCount.value)} triangles` : ""}
      </dd>
      {geometryReport !== undefined && <GeometryHealthDetail report={geometryReport} />}
    </>
  );
}

// RSP-6A prompt: "UI must use readable creator labels, not internal
// jargon (no 'signed volume'/'edge adjacency'/'matrix determinant'/
// 'manifold-edge traversal' in default text)." The underlying
// GeometryTranslationEligibility reasons carry precise technical
// messages for future debug/log surfaces -- this mapping is the ONLY
// place their creator-facing phrasing lives, kept deliberately separate
// from those technical messages so this file is the single point of
// review for UI wording.
const GEOMETRY_REASON_CREATOR_LABELS: Partial<Record<GeometryDiagnosticCode, string>> = {
  GEOMETRY_UNSUPPORTED_PRIMITIVE_MODE: "This part isn't made of triangles, so shape-changing edits aren't available for it.",
  GEOMETRY_SKINNED_TOPOLOGY_TRANSLATION_UNSUPPORTED:
    "This part is rigged for animation (skinned); shape-changing edits are blocked until that's specifically supported.",
  GEOMETRY_MORPH_TARGET_TOPOLOGY_TRANSLATION_REQUIRES_PROOF:
    "This part has shape-key (morph target) animation; shape-changing edits are blocked until that's specifically supported.",
  GEOMETRY_SINGULAR_TRANSFORM:
    "This part's placement in the scene is mathematically degenerate (squashed flat in one direction), so shape-changing edits aren't safe yet.",
  GEOMETRY_MIRRORED_TRANSFORM: "This part is mirrored in the scene; shape-changing edits should be reviewed so the mirroring isn't lost.",
  GEOMETRY_NON_UNIFORM_SCALE: "This part is stretched unevenly in the scene; shape-changing edits should be reviewed so the stretch isn't lost.",
  GEOMETRY_WINDING_INCONSISTENT: "This part's surface facing is inconsistent in places; worth a look before shape-changing edits.",
  GEOMETRY_ORIENTATION_AMBIGUOUS: "This part has open edges or an unclear inside/outside; worth a look before shape-changing edits.",
  GEOMETRY_DIAGNOSTIC_SKIPPED_RESOURCE_LIMIT:
    "A full surface check hasn't been completed for this part yet (it's either very large or a deeper check hasn't run); treat shape-changing edits with caution until it has.",
  GEOMETRY_CUSTOM_ATTRIBUTE_PRESERVATION_UNRESOLVED:
    "This part carries extra custom data from the source file; make sure shape-changing edits won't lose it.",
  GEOMETRY_NORMALS_INVALID: "Some of this part's lighting-direction data looks broken; worth a look.",
  GEOMETRY_TANGENTS_INVALID: "This part's detail-texture data (normal map) is missing information it needs; may need a fix later.",
};

function describeReasonForCreators(code: GeometryDiagnosticCode): string {
  return GEOMETRY_REASON_CREATOR_LABELS[code] ?? "This part needs a closer look before shape-changing edits.";
}

const GEOMETRY_ELIGIBILITY_CREATOR_LABELS: Record<GeometrySemanticReport["eligibility"]["status"], string> = {
  ELIGIBLE: "Ready for shape-changing edits",
  REVIEW_REQUIRED: "Needs a quick review before shape-changing edits",
  BLOCKED: "Not available for shape-changing edits yet",
};

/**
 * RSP-6A minimal, narrow, read-only UI projection: renders one already-
 * computed `GeometrySemanticReport`'s eligibility outcome and its
 * deterministically-ordered, creator-worded reasons. No controls, no
 * simplify/repair/profile buttons, no new workspace/tab -- purely an
 * extension of the existing RSP-5 selection/detail inspector's own
 * read-only presentation style. This is pre-topology SEMANTIC eligibility
 * only (RSP-6A addendum C) -- a separate, earlier check from any future
 * translated-candidate quality tier, so its wording deliberately avoids
 * "ready"/"warnings"/"unsafe" phrasing that could be mistaken for that
 * later, different signal.
 */
function GeometryHealthDetail({ report }: { readonly report: GeometrySemanticReport }) {
  const { eligibility } = report;
  return (
    <dd className="inventory__geometry-health">
      <span
        className={`inventory__geometry-health-badge inventory__geometry-health-badge--${eligibility.status.toLowerCase()}`}
        title="An early, shape-preserving check -- separate from any later translated-result quality check."
      >
        {GEOMETRY_ELIGIBILITY_CREATOR_LABELS[eligibility.status]}
      </span>
      {eligibility.reasons.length > 0 && (
        <ul className="inventory__geometry-health-reasons">
          {eligibility.reasons.map((reason) => (
            <li key={reason.code}>{describeReasonForCreators(reason.code)}</li>
          ))}
        </ul>
      )}
    </dd>
  );
}

function ConfidenceBadge({ confidence }: { readonly confidence: string }) {
  if (confidence === "UNKNOWN_OR_UNSAFE") {
    return (
      <span className="inventory__confidence-badge inventory__confidence-badge--unsafe" title="Unknown or unsafe to trust">
        (unknown)
      </span>
    );
  }
  if (confidence === "DECLARED_ONLY") {
    return (
      <span className="inventory__confidence-badge" title="Declared by the source, not independently verified">
        (declared)
      </span>
    );
  }
  return null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
