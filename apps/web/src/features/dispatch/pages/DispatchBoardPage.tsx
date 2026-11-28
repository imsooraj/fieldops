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

import type { DragEndEvent } from "@dnd-kit/core";
import {
    useDispatchTechnicians,
    useTechnicianAvailability,
    useUnassignedWorkOrders,
    useScheduledWorkOrders,
} from "../hooks/useDispatchData";

import { useUpdateWorkOrderAssignment } from "../hooks/useUpdateWorkOrderAssignment";

import { useAssignTechnician } from "../hooks/useAssignTechnician";

import type {
    TechnicianAvailabilityDTO,
    TechnicianAvailabilityStatus,
} from "../api/dispatch-api";

import type { WorkOrderDTO } from "../../work-orders/types/work-order";

import DispatchTimeline from "../components/DispatchTimeline";

import "./DispatchBoardPage.css";

const DEFAULT_DURATION_MS = 60 * 60 * 1000;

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

function formatDateTime(value: string | null): string {
    try {
        if (!value) {
            return "Not scheduled";
        }

        return new Intl.DateTimeFormat("en-IN", {
            dateStyle: "medium",
            timeStyle: "short",
        }).format(new Date(value));
    } catch (error) {
        console.error("Failed to format date:", error);
        return value ?? "Not scheduled";
    }
}

function getAvailabilityLabel(
    status: TechnicianAvailabilityStatus
): string {
    const labels: Record<TechnicianAvailabilityStatus, string> = {
        AVAILABLE: "Available",
        BUSY: "Busy",
        ON_JOB: "On job",
        UNSCHEDULED: "Unscheduled",
    };

    return labels[status];
}

function getTechnicianInitials(name: string): string {
    try {
        return name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part.charAt(0).toUpperCase())
            .join("");
    } catch (error) {
        console.error("Failed to generate technician initials:", error);
        return "T";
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
    const [selectedWorkOrderId, setSelectedWorkOrderId] = useState("");
    const [technicianId, setTechnicianId] = useState("");
    const [scheduledStart, setScheduledStart] = useState("");
    const [scheduledEnd, setScheduledEnd] = useState("");

    const workOrdersQuery = useUnassignedWorkOrders();
    const techniciansQuery = useDispatchTechnicians();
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
    const technicians = techniciansQuery.data ?? [];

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

    const availabilityQuery = useTechnicianAvailability(
        availabilityStart,
        availabilityEnd,
        Boolean(availabilityStart && availabilityEnd)
    );

    const availability = availabilityQuery.data ?? [];

    const selectedWorkOrder = useMemo(
        () =>
            workOrders.find(
                (workOrder) => workOrder.id === selectedWorkOrderId
            ),
        [workOrders, selectedWorkOrderId]
    );

    const availabilityByTechnician = useMemo(() => {
        return new Map(availability.map((item) => [item.id, item]));
    }, [availability]);

    const selectedTechnician = useMemo(
        () =>
            technicians.find(
                (technician) => technician.id === technicianId
            ),
        [technicians, technicianId]
    );

    const selectedTechnicianAvailability =
        availabilityByTechnician.get(technicianId);

    const isLoading =
        workOrdersQuery.isPending || techniciansQuery.isPending;

    const hasError = workOrdersQuery.isError || techniciansQuery.isError;

    const availableCount = availability.filter(
        (item) => item.availability === "AVAILABLE"
    ).length;

    const busyCount = availability.filter(
        (item) => item.availability === "BUSY"
    ).length;

    const onJobCount = availability.filter(
        (item) => item.availability === "ON_JOB"
    ).length;

    const unscheduledCount = availability.filter(
        (item) => item.availability === "UNSCHEDULED"
    ).length;

    const canAssign =
        Boolean(selectedWorkOrderId) &&
        Boolean(technicianId) &&
        Boolean(selectedTechnicianAvailability) &&
        isValidSchedule &&
        selectedTechnicianAvailability?.availability === "AVAILABLE";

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
                workOrdersQuery.refetch(),
                techniciansQuery.refetch(),
                scheduledWorkOrdersQuery.refetch(),
                ...(isValidSchedule ? [availabilityQuery.refetch()] : []),
            ]);
        } catch (error) {
            console.error("Unable to refresh dispatch data:", error);
        }
    };

    const handleSelectWorkOrder = (workOrder: WorkOrderDTO) => {
        try {
            setSelectedWorkOrderId(workOrder.id);
        } catch (error) {
            console.error("Unable to select work order:", error);
        }
    };

    const handleTechnicianChange = (value: string) => {
        try {
            setTechnicianId(value);
        } catch (error) {
            console.error("Unable to select technician:", error);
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

    const renderAvailabilityBadge = (status: TechnicianAvailabilityStatus) => (
        <span
            className={`dispatch-availability-badge status-${status.toLowerCase()}`}
        >
            <span className="dispatch-status-dot" />
            {getAvailabilityLabel(status)}
        </span>
    );

    const renderTechnicianDetails = (item: TechnicianAvailabilityDTO) => (
        <div className="dispatch-technician-details">
            <div className="dispatch-technician-details-header">
                <div className="dispatch-technician-avatar">
                    {getTechnicianInitials(item.name)}
                </div>

                <div className="dispatch-technician-identity">
                    <strong>{item.name}</strong>
                    <span>{item.email}</span>
                    <span>{item.skills.length ? item.skills.join(" · ") : "No skills recorded"}</span>
                </div>

                {renderAvailabilityBadge(item.availability)}
            </div>

            <div className="dispatch-workload">
                <span>
                    <strong>{item.workload.activeAssignments}</strong>
                    Active jobs
                </span>

                <span>
                    <strong>{item.workload.conflictingAssignments}</strong>
                    Conflicts
                </span>

                <span>
                    <strong>{item.workload.unscheduledAssignments}</strong>
                    Unscheduled
                </span>
            </div>

            {item.currentJob && (
                <div className="dispatch-technician-notice notice-on-job">
                    Currently working: {item.currentJob.title}
                </div>
            )}

            {item.conflicts.length > 0 && (
                <div className="dispatch-conflict-list">
                    <strong>Conflicting work orders</strong>

                    {item.conflicts.map((conflict) => (
                        <div
                            className="dispatch-conflict-item"
                            key={conflict.assignmentId}
                        >
                            <span>{conflict.workOrderTitle}</span>
                            <small>
                                {formatDateTime(conflict.scheduledStart)}
                                {" – "}
                                {formatDateTime(conflict.scheduledEnd)}
                            </small>
                        </div>
                    ))}
                </div>
            )}

            {item.unscheduledAssignments.length > 0 && (
                <div className="dispatch-technician-notice notice-unscheduled">
                    This technician has active assignments without scheduled
                    dates. Resolve those assignments before assigning another
                    work order.
                </div>
            )}
        </div>
    );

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
                        disabled={isLoading || availabilityQuery.isFetching}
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
                        <strong>{technicians.length}</strong>
                        <small>Active organization members</small>
                    </article>

                    <article className="dispatch-stat-card">
                        <span>Selected work order</span>
                        <strong>{selectedWorkOrder ? "1" : "0"}</strong>
                        <small>
                            {selectedWorkOrder?.title ?? "No job selected"}
                        </small>
                    </article>
                </section>

                <section className="dispatch-availability-section">
                    <div className="dispatch-section-heading">
                        <div>
                            <h2>Technician availability</h2>
                            <p>
                                Availability is calculated using your selected
                                schedule.
                            </p>
                        </div>

                        {availabilityQuery.isFetching && (
                            <span className="dispatch-loading-label">
                                Updating...
                            </span>
                        )}
                    </div>

                    {!isValidSchedule && (
                        <div className="dispatch-availability-placeholder">
                            Select a valid scheduled start and end time below to
                            calculate technician availability.
                        </div>
                    )}

                    {isValidSchedule && availabilityQuery.isPending && (
                        <div className="dispatch-availability-placeholder">
                            Checking technician availability...
                        </div>
                    )}

                    {availabilityQuery.isError && (
                        <div className="dispatch-error" role="alert">
                            <div>
                                <strong>
                                    Unable to load technician availability
                                </strong>
                                <p>
                                    {availabilityQuery.error instanceof Error
                                        ? availabilityQuery.error.message
                                        : "Please try again."}
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={() => availabilityQuery.refetch()}
                            >
                                Retry
                            </button>
                        </div>
                    )}

                    {isValidSchedule && availabilityQuery.data && (
                        <>
                            <div className="dispatch-availability-summary">
                                <div>
                                    <strong>{availableCount}</strong>
                                    <span>Available</span>
                                </div>

                                <div>
                                    <strong>{busyCount}</strong>
                                    <span>Busy</span>
                                </div>

                                <div>
                                    <strong>{onJobCount}</strong>
                                    <span>On job</span>
                                </div>

                                <div>
                                    <strong>{unscheduledCount}</strong>
                                    <span>Unscheduled</span>
                                </div>
                            </div>

                            <div className="dispatch-technician-grid">
                                {availability.map((item) => (
                                    <article
                                        className="dispatch-technician-card"
                                        key={item.id}
                                    >
                                        {renderTechnicianDetails(item)}
                                    </article>
                                ))}

                                {availability.length === 0 && (
                                    <div className="dispatch-availability-placeholder">
                                        No active technicians found.
                                    </div>
                                )}
                            </div>
                        </>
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

                <DispatchTimeline
                    technicians={technicians}
                    workOrders={scheduledWorkOrdersQuery.data ?? []}
                    isLoading={scheduledWorkOrdersQuery.isPending}
                    isError={scheduledWorkOrdersQuery.isError}
                    onRetry={() => scheduledWorkOrdersQuery.refetch()}
                />

                <div className="dispatch-content">
                    <section className="dispatch-work-orders">
                        <div className="dispatch-section-heading">
                            <div>
                                <h2>Unassigned work orders</h2>
                                <p>
                                    Drag a job onto a technician's timeline, or
                                    select it to assign manually.
                                </p>
                            </div>

                            <span className="dispatch-count">
                                {workOrders.length} jobs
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

                    <section className="dispatch-assignment-panel">
                        <div className="dispatch-section-heading">
                            <div>
                                <h2>Assign technician</h2>
                                <p>Choose a technician and schedule the visit.</p>
                            </div>
                        </div>

                        <div className="dispatch-form">
                            <div className="dispatch-selected-job">
                                <span>SELECTED WORK ORDER</span>

                                {selectedWorkOrder ? (
                                    <>
                                        <strong>{selectedWorkOrder.title}</strong>
                                        <small>
                                            #{selectedWorkOrder.id.slice(0, 8)} ·{" "}
                                            {formatStatus(selectedWorkOrder.status)}
                                        </small>
                                    </>
                                ) : (
                                    <p>Select a work order from the list.</p>
                                )}
                            </div>

                            <div className="dispatch-field">
                                <label htmlFor="dispatch-start">
                                    Scheduled start
                                </label>

                                <input
                                    id="dispatch-start"
                                    type="datetime-local"
                                    value={scheduledStart}
                                    onChange={(event) =>
                                        handleScheduleChange(
                                            "start",
                                            event.target.value
                                        )
                                    }
                                />
                            </div>

                            <div className="dispatch-field">
                                <label htmlFor="dispatch-end">Scheduled end</label>

                                <input
                                    id="dispatch-end"
                                    type="datetime-local"
                                    value={scheduledEnd}
                                    min={scheduledStart || undefined}
                                    onChange={(event) =>
                                        handleScheduleChange(
                                            "end",
                                            event.target.value
                                        )
                                    }
                                />
                            </div>

                            {scheduledStart && scheduledEnd && !isValidSchedule && (
                                <p className="dispatch-validation-message">
                                    End time must be later than start time.
                                </p>
                            )}

                            <div className="dispatch-field">
                                <label htmlFor="dispatch-technician">
                                    Technician
                                </label>

                                <select
                                    id="dispatch-technician"
                                    value={technicianId}
                                    onChange={(event) =>
                                        handleTechnicianChange(event.target.value)
                                    }
                                    disabled={
                                        !isValidSchedule ||
                                        availabilityQuery.isPending ||
                                        availabilityQuery.isError
                                    }
                                >
                                    <option value="">Select technician</option>

                                    {technicians.map((technician) => {
                                        const technicianAvailability =
                                            availabilityByTechnician.get(
                                                technician.id
                                            );

                                        const status =
                                            technicianAvailability?.availability;

                                        const isUnavailable =
                                            status !== "AVAILABLE";

                                        return (
                                            <option
                                                key={technician.id}
                                                value={technician.id}
                                                disabled={isUnavailable}
                                            >
                                                {technician.name}
                                                {status
                                                    ? ` — ${getAvailabilityLabel(status)}`
                                                    : " — Checking availability"}
                                            </option>
                                        );
                                    })}
                                </select>

                                {!isValidSchedule && (
                                    <small className="dispatch-field-hint">
                                        Select a valid time window first.
                                    </small>
                                )}

                                {availabilityQuery.isError && (
                                    <small className="dispatch-field-hint">
                                        Availability could not be verified.
                                        Assignment is disabled until it can be
                                        checked.
                                    </small>
                                )}
                            </div>

                            {selectedTechnician && (
                                <div className="dispatch-technician-preview">
                                    <div className="dispatch-technician-avatar">
                                        {getTechnicianInitials(
                                            selectedTechnician.name
                                        )}
                                    </div>

                                    <div className="dispatch-technician-identity">
                                        <strong>{selectedTechnician.name}</strong>
                                        <span>{selectedTechnician.email}</span>
                                    </div>

                                    {selectedTechnicianAvailability &&
                                        renderAvailabilityBadge(
                                            selectedTechnicianAvailability.availability
                                        )}
                                </div>
                            )}

                            {selectedTechnicianAvailability?.availability ===
                                "UNSCHEDULED" && (
                                <div className="dispatch-technician-notice notice-unscheduled">
                                    This technician has active assignments
                                    without complete schedule dates. Review them
                                    before assigning another job.
                                </div>
                            )}

                            {selectedTechnicianAvailability?.conflicts.length ? (
                                <div className="dispatch-conflict-list">
                                    <strong>Conflicting work orders</strong>

                                    {selectedTechnicianAvailability.conflicts.map(
                                        (conflict) => (
                                            <div
                                                className="dispatch-conflict-item"
                                                key={conflict.assignmentId}
                                            >
                                                <span>
                                                    {conflict.workOrderTitle}
                                                </span>
                                                <small>
                                                    {formatDateTime(
                                                        conflict.scheduledStart
                                                    )}
                                                    {" – "}
                                                    {formatDateTime(
                                                        conflict.scheduledEnd
                                                    )}
                                                </small>
                                            </div>
                                        )
                                    )}
                                </div>
                            ) : null}

                            <button
                                type="button"
                                className="dispatch-assign-button"
                                disabled={
                                    !canAssign ||
                                    assignMutation.isPending ||
                                    isLoading ||
                                    availabilityQuery.isFetching
                                }
                                onClick={handleAssign}
                            >
                                {assignMutation.isPending
                                    ? "Assigning..."
                                    : "Assign work order"}
                            </button>

                            <p className="dispatch-form-note">
                                Availability is checked for the selected
                                schedule. The backend assignment validation
                                remains authoritative.
                            </p>
                        </div>
                    </section>
                </div>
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