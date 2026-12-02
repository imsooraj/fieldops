import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

import {
    DndContext,
    PointerSensor,
    pointerWithin,
    useDraggable,
    useSensor,
    useSensors,
} from "@dnd-kit/core";
import { useQueryClient } from "@tanstack/react-query";
import { toLocalInput } from "../../../lib/format";

import type { DragEndEvent } from "@dnd-kit/core";
import {
    useUnassignedWorkOrders,
    useScheduledWorkOrders,
} from "../hooks/useDispatchData";

import { useUpdateWorkOrderAssignment } from "../hooks/useUpdateWorkOrderAssignment";

import { useAssignTechnician } from "../hooks/useAssignTechnician";

import {
    useDebounced,
    useTechnicianDirectory,
    useTechnicianPage,
} from "../hooks/useTechnicianDirectory";
import AssignmentPanel from "../components/AssignmentPanel";
import TechnicianDirectory from "../components/TechnicianDirectory";

import type { WorkOrderDTO } from "../../work-orders/types/work-order";

import DispatchTimeline from "../components/DispatchTimeline";

import "./DispatchBoardPage.css";

const DEFAULT_DURATION_MS = 60 * 60 * 1000;
const TIMELINE_PAGE_SIZE = 20;

type DraggableWorkOrderCardProps = {
    workOrder: WorkOrderDTO;
    selected: boolean;
    disabled?: boolean;
    onSelect: (workOrder: WorkOrderDTO) => void;
};

function formatStatus(status: string): string {
    try {
        return status.replaceAll("_", " ");
    } catch (error) {
        console.error("Failed to format status:", error);
        return status;
    }
}

function formatPriority(priority: string): string {
    try {
        return priority.charAt(0) + priority.slice(1).toLowerCase();
    } catch (error) {
        console.error("Failed to format priority:", error);
        return priority;
    }
}

function toISOString(value: string): string {
    try {
        return new Date(value).toISOString();
    } catch (error) {
        console.error("Failed to convert date:", error);
        return "";
    }
}

function DispatchBoardPage() {
    const queryClient = useQueryClient();
    const [selectedWorkOrderId, setSelectedWorkOrderId] = useState("");
    const [technicianId, setTechnicianId] = useState("");
    const [scheduledStart, setScheduledStart] = useState("");
    const [scheduledEnd, setScheduledEnd] = useState("");

    const [view, setView] = useState<"directory" | "timeline">("directory");
    const [timelinePage, setTimelinePage] = useState(1);
    const [timelineSearch, setTimelineSearch] = useState("");
    const settledTimelineSearch = useDebounced(timelineSearch.trim());

    const workOrdersQuery = useUnassignedWorkOrders();
    const techniciansQuery = useTechnicianPage(
        timelinePage,
        TIMELINE_PAGE_SIZE,
        settledTimelineSearch
    );
    const assignMutation = useAssignTechnician();
const updateAssignmentMutation = useUpdateWorkOrderAssignment();
    const scheduledWorkOrdersQuery = useScheduledWorkOrders();

    // Hooks must be called inside the component.
    // The distance constraint lets a normal click select a card
    // instead of starting a drag.
    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 6,
            },
        })
    );

    const workOrders = workOrdersQuery.data ?? [];
    const technicians = techniciansQuery.data?.data ?? [];
    const technicianPages = techniciansQuery.data?.pagination.totalPages ?? 1;
    // An unfiltered request carries the real head count.
    const headCountQuery = useTechnicianPage(1, 1, "");
    const technicianCount = headCountQuery.data?.pagination.totalRecords;

    const isValidSchedule =
        Boolean(scheduledStart) &&
        Boolean(scheduledEnd) &&
        new Date(scheduledEnd).getTime() >
            new Date(scheduledStart).getTime();

    const availabilityStart = isValidSchedule
        ? toISOString(scheduledStart)
        : "";

    const availabilityEnd = isValidSchedule
        ? toISOString(scheduledEnd)
        : "";

    const selectedWorkOrder = useMemo(
        () =>
            workOrders.find(
                (workOrder) => workOrder.id === selectedWorkOrderId
            ),
        [workOrders, selectedWorkOrderId]
    );

    // The chosen person is re-checked for this window, whatever page they were on.
    const selectedQuery = useTechnicianDirectory(
        { start: availabilityStart, end: availabilityEnd, technicianId },
        Boolean(technicianId && availabilityStart && availabilityEnd)
    );
    const selectedTechnician = technicianId ? selectedQuery.data?.data[0] : undefined;

    const isLoading =
        workOrdersQuery.isPending || techniciansQuery.isPending;

    const hasError = workOrdersQuery.isError || techniciansQuery.isError;

    const canAssign =
        Boolean(selectedWorkOrderId) &&
        isValidSchedule &&
        selectedTechnician?.id === technicianId &&
        selectedTechnician?.availability === "AVAILABLE" &&
        !selectedQuery.isFetching &&
        !selectedQuery.isError;

    const resetAssignmentForm = () => {
        setSelectedWorkOrderId("");
        setTechnicianId("");
        setScheduledStart("");
        setScheduledEnd("");
    };

    const refreshDispatchData = async () => {
        await Promise.all([
            workOrdersQuery.refetch(),
            scheduledWorkOrdersQuery.refetch(),
        ]);
    };

    const handleAssign = async () => {
        try {
            if (!canAssign) {
                return;
            }

            await assignMutation.mutateAsync({
                workOrderId: selectedWorkOrderId,
                payload: {
                    technicianId,
                    scheduledStart: availabilityStart,
                    scheduledEnd: availabilityEnd,
                },
            });

            resetAssignmentForm();
            await refreshDispatchData();
        } catch (error) {
            console.error("Unable to assign work order:", error);
        }
    };

    
const handleDragEnd = async (event: DragEndEvent) => {
    try {
        const { active, over } = event;

        if (
            !over ||
            assignMutation.isPending ||
            updateAssignmentMutation.isPending
        ) {
            return;
        }

        const activeData = active.data.current;
        const dropData = over.data.current;

        if (dropData?.type !== "timeline-slot") {
            return;
        }

        const droppedTechnicianId = dropData.technicianId as string;
        const droppedStart = new Date(
            dropData.scheduledStart as string
        );

        if (
            !droppedTechnicianId ||
            Number.isNaN(droppedStart.getTime())
        ) {
            return;
        }

        // Case 1: Assign an unassigned work order.
        if (activeData?.type === "unassigned-work-order") {
            const workOrderId = activeData.workOrderId as string;

            if (!workOrderId) {
                return;
            }

            const droppedEnd = new Date(
                droppedStart.getTime() + DEFAULT_DURATION_MS
            );

            await assignMutation.mutateAsync({
                workOrderId,
                payload: {
                    technicianId: droppedTechnicianId,
                    scheduledStart: droppedStart.toISOString(),
                    scheduledEnd: droppedEnd.toISOString(),
                },
            });

            resetAssignmentForm();
            await refreshDispatchData();
            return;
        }

        // Case 2: Reschedule an existing assignment.
        if (activeData?.type === "scheduled-work-order") {
            const workOrderId = activeData.workOrderId as string;
            const assignmentId = activeData.assignmentId as string;

            const originalStart = new Date(
                activeData.scheduledStart as string
            );

            const originalEnd = new Date(
                activeData.scheduledEnd as string
            );

            if (
                !workOrderId ||
                !assignmentId ||
                Number.isNaN(originalStart.getTime()) ||
                Number.isNaN(originalEnd.getTime()) ||
                originalEnd.getTime() <= originalStart.getTime()
            ) {
                return;
            }

            // Preserve the original assignment duration.
            const durationMs =
                originalEnd.getTime() - originalStart.getTime();

            const droppedEnd = new Date(
                droppedStart.getTime() + durationMs
            );

            await updateAssignmentMutation.mutateAsync({
                workOrderId,
                assignmentId,
                payload: {
                    technicianId: droppedTechnicianId,
                    scheduledStart: droppedStart.toISOString(),
                    scheduledEnd: droppedEnd.toISOString(),
                },
            });

            await refreshDispatchData();
        }
    } catch (error) {
        console.error(
            "Failed to process timeline drag and drop:",
            error
        );
    }
};

    const handleRetry = async () => {
        try {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["dispatch"] }),
                workOrdersQuery.refetch(),
                techniciansQuery.refetch(),
                scheduledWorkOrdersQuery.refetch(),
            ]);
        } catch (error) {
            console.error("Unable to refresh dispatch data:", error);
        }
    };

    const handleSelectWorkOrder = (workOrder: WorkOrderDTO) => {
        try {
            assignMutation.reset();
            updateAssignmentMutation.reset();
            setSelectedWorkOrderId(workOrder.id);
            setScheduledStart(toLocalInput(workOrder.scheduledStart));
            setScheduledEnd(toLocalInput(workOrder.scheduledEnd));
            setTechnicianId("");
        } catch (error) {
            console.error("Unable to select work order:", error);
        }
    };

    const handleScheduleChange = (field: "start" | "end", value: string) => {
        try {
            if (field === "start") {
                setScheduledStart(value);
            } else {
                setScheduledEnd(value);
            }

            setTechnicianId("");
        } catch (error) {
            console.error("Unable to update schedule:", error);
        }
    };

    return (
        <DndContext
            sensors={sensors}
            collisionDetection={pointerWithin}
            onDragEnd={handleDragEnd}
        >
            <div className="dispatch-page">
                <header className="dispatch-header">
                    <div>
                        <span className="dispatch-eyebrow">OPERATIONS</span>
                        <h1>Dispatch Board</h1>
                        <p>
                            Assign available technicians to work orders and
                            schedule their visits.
                        </p>
                    </div>

                    <button
                        type="button"
                        className="dispatch-refresh-button"
                        onClick={handleRetry}
                        disabled={isLoading}
                    >
                        ↻ Refresh
                    </button>
                </header>

                <section className="dispatch-stats">
                    <article className="dispatch-stat-card">
                        <span>Unassigned jobs</span>
                        <strong>{workOrders.length}</strong>
                        <small>Waiting for assignment</small>
                    </article>

                    <article className="dispatch-stat-card">
                        <span>Active technicians</span>
                        <strong>{technicianCount ?? "—"}</strong>
                        <small>Active organization members</small>
                    </article>

                    <article className="dispatch-stat-card">
                        <span>Selected work order</span>
                        <strong>{selectedWorkOrder ? "1" : "—"}</strong>
                        <small>
                            {selectedWorkOrder?.title ?? "No job selected"}
                        </small>
                    </article>
                </section>

                <section className="dispatch-work-orders">
                    <div className="dispatch-section-heading">
                        <div>
                            <h2>Unassigned work orders</h2>
                            <p>
                                Select a job to find a technician, or drag it onto
                                the schedule timeline.
                            </p>
                        </div>

                        <span className="dispatch-count">
                            {workOrders.length} {workOrders.length === 1 ? "job" : "jobs"}
                        </span>
                    </div>

                    {isLoading && (
                        <div className="dispatch-empty-state">
                            Loading dispatch data...
                        </div>
                    )}

                    {!isLoading && !hasError && workOrders.length === 0 && (
                        <div className="dispatch-empty-state">
                            <span className="dispatch-empty-icon">✓</span>
                            <strong>All caught up</strong>
                            <p>
                                There are no unassigned work orders right
                                now.
                            </p>
                        </div>
                    )}

                    {!isLoading && workOrders.length > 0 && (
                        <div className="dispatch-job-list">
                            {workOrders.map((workOrder) => (
                                <DraggableWorkOrderCard
                                    key={workOrder.id}
                                    workOrder={workOrder}
                                    selected={
                                        selectedWorkOrderId === workOrder.id
                                    }
                                    disabled={
assignMutation.isPending ||
updateAssignmentMutation.isPending
}
                                    onSelect={handleSelectWorkOrder}
                                />
                            ))}
                        </div>
                    )}
                </section>

                {hasError && (
                    <div className="dispatch-error" role="alert">
                        <div>
                            <strong>Unable to load dispatch data</strong>
                            <p>
                                {workOrdersQuery.error instanceof Error
                                    ? workOrdersQuery.error.message
                                    : techniciansQuery.error instanceof Error
                                      ? techniciansQuery.error.message
                                      : "Please try again."}
                            </p>
                        </div>

                        <button type="button" onClick={handleRetry}>
                            Retry
                        </button>
                    </div>
                )}

                {assignMutation.isPending && (
                    <div className="dispatch-success" role="status">
                        Assigning work order...
                    </div>
                )}

                {assignMutation.isSuccess && (
                    <div className="dispatch-success" role="status">
                        Technician assigned successfully.
                    </div>
                )}

                {assignMutation.isError && (
                    <div className="dispatch-error" role="alert">
                        <div>
                            <strong>Assignment failed</strong>
                            <p>
                                {assignMutation.error instanceof Error
                                    ? assignMutation.error.message
                                    : "Unable to assign this work order."}
                            </p>
                        </div>
                    </div>
                )}

                {updateAssignmentMutation.isError && (
                    <div className="dispatch-error" role="alert">
                        <div>
                            <strong>Reschedule failed</strong>
                            <p>
                                {updateAssignmentMutation.error instanceof Error
                                    ? updateAssignmentMutation.error.message
                                    : "Unable to move this job."}
                            </p>
                        </div>
                    </div>
                )}

                <div className="dispatch-views" role="group" aria-label="Board view">
                    <button
                        type="button"
                        aria-pressed={view === "directory"}
                        onClick={() => setView("directory")}
                    >
                        Find a technician
                    </button>
                    <button
                        type="button"
                        aria-pressed={view === "timeline"}
                        onClick={() => setView("timeline")}
                    >
                        Schedule timeline
                    </button>
                </div>

                {/* Hidden rather than removed, so filters and page survive a switch. */}
                <div className="dispatch-view" hidden={view !== "directory"}>
                    <AssignmentPanel
                        workOrder={selectedWorkOrder}
                        start={scheduledStart}
                        end={scheduledEnd}
                        windowIso={{ start: availabilityStart, end: availabilityEnd }}
                        onScheduleChange={handleScheduleChange}
                        technician={selectedTechnician}
                        checking={Boolean(technicianId) && selectedQuery.isFetching}
                        onClearTechnician={() => setTechnicianId("")}
                        canAssign={canAssign}
                        assigning={assignMutation.isPending}
                        onAssign={handleAssign}
                    />
                    <TechnicianDirectory
                        start={availabilityStart}
                        end={availabilityEnd}
                        requiredSkills={selectedWorkOrder?.requiredSkills ?? []}
                        selectedId={technicianId}
                        onSelect={setTechnicianId}
                    />
                </div>

                {view === "timeline" && (
                    <div className="dispatch-view">
                        <div className="dispatch-timeline-pager">
                            <input
                                type="search"
                                aria-label="Find technicians on the timeline"
                                placeholder="Find technician by name or email"
                                value={timelineSearch}
                                onChange={(event) => {
                                    setTimelineSearch(event.target.value);
                                    setTimelinePage(1);
                                }}
                            />
                            <button
                                type="button"
                                disabled={timelinePage <= 1}
                                onClick={() => setTimelinePage(timelinePage - 1)}
                            >
                                Previous
                            </button>
                            <span>
                                Page {timelinePage} of {Math.max(1, technicianPages)}
                            </span>
                            <button
                                type="button"
                                disabled={timelinePage >= technicianPages}
                                onClick={() => setTimelinePage(timelinePage + 1)}
                            >
                                Next
                            </button>
                        </div>
                        <DispatchTimeline
                            technicians={technicians}
                            workOrders={scheduledWorkOrdersQuery.data ?? []}
                            isLoading={scheduledWorkOrdersQuery.isPending || techniciansQuery.isPending}
                            isError={scheduledWorkOrdersQuery.isError}
                            onRetry={() => scheduledWorkOrdersQuery.refetch()}
                        />
                    </div>
                )}
            </div>
        </DndContext>
    );
}

function DraggableWorkOrderCard({
    workOrder,
    selected,
    disabled = false,
    onSelect,
}: DraggableWorkOrderCardProps) {
    const { attributes, listeners, setNodeRef, transform, isDragging } =
        useDraggable({
            id: `work-order-${workOrder.id}`,
            disabled,
            data: {
                type: "unassigned-work-order",
                workOrderId: workOrder.id,
            },
        });

    // Move the card with the pointer while dragging.
    const style: CSSProperties | undefined = transform
        ? {
              transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
              zIndex: 1000,
              position: "relative",
          }
        : undefined;

    
return (
    <button
        ref={setNodeRef}
        type="button"
        style={style}
        className={`dispatch-job-card ${selected ? "selected" : ""} ${
            isDragging ? "is-dragging" : ""
        }`}
        onClick={() => onSelect(workOrder)}
        {...attributes}
        {...listeners}
    >
        <span className="dispatch-job-top">
            <span className="dispatch-job-id">
                #{workOrder.id.slice(0, 8)}
            </span>

            <span
                className={`dispatch-priority priority-${workOrder.priority.toLowerCase()}`}
            >
                {formatPriority(workOrder.priority)}
            </span>
        </span>

        <strong className="dispatch-job-title">
            {workOrder.title}
        </strong>

        <span className="dispatch-job-bottom">
            <span>{formatStatus(workOrder.status)}</span>
            <span>{selected ? "Selected ✓" : "Drag or select job →"}</span>
        </span>
    </button>
);

}

export default DispatchBoardPage;