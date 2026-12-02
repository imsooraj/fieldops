
import { useMemo, useState, type CSSProperties } from "react";

import { useDraggable, useDroppable } from "@dnd-kit/core";
import type { TechnicianDTO } from "../api/dispatch-api";
import type {
    WorkOrderDTO,
    WorkOrderAssignmentDTO,
} from "../../work-orders/types/work-order";

import "./DispatchTimeline.css";

type TimelineView = "DAY" | "WEEK";


type TimelineJob = {
    id: string;
    assignmentId: string;
    workOrderId: string;
    technicianId: string;
    title: string;
    status: string;
    priority: string;
    start: Date;
    end: Date;
};

type Props = {
    technicians: TechnicianDTO[];
    workOrders: WorkOrderDTO[];
    isLoading?: boolean;
    isError?: boolean;
    onRetry?: () => void;
};

type TimelineDropTargetProps = {
    technicianId: string;
    date: Date;
    hour: number;
};

const HOURS = Array.from({ length: 24 }, (_, index) => index);

// On narrow screens most of the day is off-screen, so start the view at 07:00.
const TECHNICIAN_COLUMN_PX = 190;
const showWorkingHours = (element: HTMLDivElement | null) => {
    if (element && element.scrollLeft === 0 && element.clientWidth < element.scrollWidth * 0.7) {
        element.scrollLeft = ((element.scrollWidth - TECHNICIAN_COLUMN_PX) * 7) / 24;
    }
};

function startOfDay(date: Date): Date {
    const result = new Date(date);
    result.setHours(0, 0, 0, 0);
    return result;
}

function startOfWeek(date: Date): Date {
    const result = startOfDay(date);
    const day = result.getDay();
    const difference = day === 0 ? -6 : 1 - day;

    result.setDate(result.getDate() + difference);
    return result;
}

function addDays(date: Date, amount: number): Date {
    const result = new Date(date);
    result.setDate(result.getDate() + amount);
    return result;
}

function getDateKey(date: Date): string {
    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
    ].join("-");
}

function formatTime(date: Date): string {
    return new Intl.DateTimeFormat("en-IN", {
        hour: "numeric",
        minute: "2-digit",
    }).format(date);
}

// function formatDay(date: Date): string {
//   return new Intl.DateTimeFormat("en-IN", {
//     weekday: "short",
//     day: "numeric",
//     month: "short",
//   }).format(date);
// }

function formatRange(date: Date, view: TimelineView): string {
    try {
        if (view === "DAY") {
            return new Intl.DateTimeFormat("en-IN", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
            }).format(date);
        }

        const weekStart = startOfWeek(date);
        const weekEnd = addDays(weekStart, 6);

        const startLabel = new Intl.DateTimeFormat("en-IN", {
            day: "numeric",
            month: "short",
        }).format(weekStart);

        const endLabel = new Intl.DateTimeFormat("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
        }).format(weekEnd);

        return `${startLabel} – ${endLabel}`;
    } catch (error) {
        console.error("Failed to format timeline range:", error);
        return "";
    }
}

function getActiveAssignments(
    workOrder: WorkOrderDTO
): WorkOrderAssignmentDTO[] {
    try {
        return (workOrder.assignments ?? []).filter(
            (assignment) => assignment.unassignedAt === null
        );
    } catch (error) {
        console.error("Failed to read work-order assignments:", error);
        return [];
    }
}

function getJobsForTechnician(
    technicianId: string,
    workOrders: WorkOrderDTO[]
): TimelineJob[] {
    try {
        const jobs: TimelineJob[] = [];

        for (const workOrder of workOrders) {
            const assignments = getActiveAssignments(workOrder);

            for (const assignment of assignments) {
                if (assignment.technicianId !== technicianId) {
                    continue;
                }

                if (!assignment.scheduledStart || !assignment.scheduledEnd) {
                    continue;
                }

                const start = new Date(assignment.scheduledStart);
                const end = new Date(assignment.scheduledEnd);

                if (
                    Number.isNaN(start.getTime()) ||
                    Number.isNaN(end.getTime()) ||
                    end <= start
                ) {
                    continue;
                }

                jobs.push({
    id: assignment.id,
    assignmentId: assignment.id,
    workOrderId: workOrder.id,
    technicianId,
    title: workOrder.title,
    status: workOrder.status,
    priority: workOrder.priority,
    start,
    end,
});
            }
        }

        return jobs.sort(
            (first, second) => first.start.getTime() - second.start.getTime()
        );
    } catch (error) {
        console.error("Failed to build technician timeline:", error);
        return [];
    }
}

function getJobsForDay(
    jobs: TimelineJob[],
    date: Date
): TimelineJob[] {
    try {
        const dayStart = startOfDay(date);
        const dayEnd = addDays(dayStart, 1);

        return jobs.filter(
            (job) => job.start < dayEnd && job.end > dayStart
        );
    } catch (error) {
        console.error("Failed to filter daily jobs:", error);
        return [];
    }
}

function getJobPosition(job: TimelineJob, date: Date) {
    try {
        const dayStart = startOfDay(date);
        const dayEnd = addDays(dayStart, 1);

        const visibleStart = new Date(
            Math.max(job.start.getTime(), dayStart.getTime())
        );

        const visibleEnd = new Date(
            Math.min(job.end.getTime(), dayEnd.getTime())
        );

        const startMinutes =
            visibleStart.getHours() * 60 + visibleStart.getMinutes();

        const endMinutes =
            visibleEnd.getHours() * 60 + visibleEnd.getMinutes();

        const left = (startMinutes / 1440) * 100;
        const width = Math.max(((endMinutes - startMinutes) / 1440) * 100, 1.2);

        return {
            left: `${left}%`,
            width: `${Math.min(width, 100 - left)}%`,
        };
    } catch (error) {
        console.error("Failed to calculate timeline position:", error);
        return { left: "0%", width: "1%" };
    }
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


function TimelineDropTarget({
  technicianId,
  date,
  hour,
}: TimelineDropTargetProps) {
  const scheduledStart = new Date(date);
  scheduledStart.setHours(hour, 0, 0, 0);

  const { setNodeRef, isOver } = useDroppable({
    id: `slot-${technicianId}-${scheduledStart.getTime()}`,
    data: {
      type: "timeline-slot",
      technicianId,
      scheduledStart: scheduledStart.toISOString(),
    },
  });

  return (
    <div
      ref={setNodeRef}
      className={`dispatch-day-grid-hour ${
        isOver ? "is-over" : ""
      }`}
      aria-label={`${hour}:00 drop slot`}
    />
  );
}


type DraggableTimelineJobProps = {
    job: TimelineJob;
};

function DraggableTimelineJob({
    job,
}: DraggableTimelineJobProps) {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        isDragging,
    } = useDraggable({
        id: `scheduled-job-${job.assignmentId}`,
        data: {
            type: "scheduled-work-order",
            workOrderId: job.workOrderId,
            assignmentId: job.assignmentId,
            technicianId: job.technicianId,
            scheduledStart: job.start.toISOString(),
            scheduledEnd: job.end.toISOString(),
        },
    });

    const style: CSSProperties | undefined = transform
        ? {
              transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
              zIndex: 1000,
              position: "relative",
          }
        : undefined;

    return (
        <div
            ref={setNodeRef}
            style={style}
            className={`dispatch-timeline-job status-${job.status.toLowerCase()} ${
                isDragging ? "is-dragging" : ""
            }`}
            title={`${job.title} · ${formatTime(job.start)} – ${formatTime(job.end)}`}
            {...attributes}
            {...listeners}
        >
            <strong>{job.title}</strong>

            <span>
                {formatTime(job.start)} – {formatTime(job.end)}
            </span>
        </div>
    );
}


function DispatchTimeline({
    technicians,
    workOrders,
    isLoading = false,
    isError = false,
    onRetry,
}: Props) {
    const [view, setView] = useState<TimelineView>("DAY");
    const [selectedDate, setSelectedDate] = useState(
        () => startOfDay(new Date())
    );

    const weekStart = useMemo(
        () => startOfWeek(selectedDate),
        [selectedDate]
    );

    const weekDays = useMemo(
        () => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)),
        [weekStart]
    );

    const todayKey = getDateKey(new Date());

    const technicianJobs = useMemo(() => {
        const result = new Map<string, TimelineJob[]>();

        for (const technician of technicians) {
            result.set(
                technician.id,
                getJobsForTechnician(technician.id, workOrders)
            );
        }

        return result;
    }, [technicians, workOrders]);

    const scheduledJobCount = useMemo(() => {
        return Array.from(technicianJobs.values()).reduce(
            (total, jobs) => total + jobs.length,
            0
        );
    }, [technicianJobs]);

    const changeDate = (direction: number) => {
        try {
            const amount = view === "DAY" ? direction : direction * 7;
            setSelectedDate((current) => addDays(current, amount));
        } catch (error) {
            console.error("Failed to change timeline date:", error);
        }
    };

    const goToToday = () => {
        try {
            setSelectedDate(startOfDay(new Date()));
        } catch (error) {
            console.error("Failed to navigate to today:", error);
        }
    };

    const renderTechnician = (technician: TechnicianDTO) => (
        <div className="dispatch-timeline-technician" key={technician.id}>
            <div className="dispatch-timeline-technician-info">
                <div className="dispatch-timeline-avatar">
                    {getTechnicianInitials(technician.name)}
                </div>

                <div>
                    <strong>{technician.name}</strong>
                    <span>{technician.email}</span>
                </div>
            </div>
        </div>
    );

    const renderJob = (job: TimelineJob, compact = false) => (
        <div
            key={job.id}
            className={`dispatch-timeline-job status-${job.status.toLowerCase()}`}
            title={`${job.title} · ${formatTime(job.start)} – ${formatTime(job.end)}`}
        >
            <strong>{job.title}</strong>
            <span>
                {formatTime(job.start)} – {formatTime(job.end)}
            </span>
            {!compact && (
                <small>
                    {job.priority} · {job.status.replaceAll("_", " ")}
                </small>
            )}
        </div>
    );

    return (
        <section className="dispatch-timeline-section">
            <div className="dispatch-timeline-header">
                <div>
                    <h2>Technician schedule</h2>
                    <p>
                        View assigned work orders across your technicians.
                    </p>
                </div>

                <div className="dispatch-timeline-controls">
                    <div className="dispatch-timeline-view-toggle">
                        <button
                            type="button"
                            className={view === "DAY" ? "active" : ""}
                            onClick={() => setView("DAY")}
                        >
                            Day
                        </button>

                        <button
                            type="button"
                            className={view === "WEEK" ? "active" : ""}
                            onClick={() => setView("WEEK")}
                        >
                            Week
                        </button>
                    </div>

                    <div className="dispatch-timeline-navigation">
                        <button
                            type="button"
                            onClick={() => changeDate(-1)}
                            aria-label="Previous period"
                        >
                            ‹
                        </button>

                        <button type="button" onClick={goToToday}>
                            Today
                        </button>

                        <button
                            type="button"
                            onClick={() => changeDate(1)}
                            aria-label="Next period"
                        >
                            ›
                        </button>
                    </div>
                </div>
            </div>

            <div className="dispatch-timeline-date-heading">
                <strong>{formatRange(selectedDate, view)}</strong>
                <span>{scheduledJobCount} scheduled assignments loaded</span>
            </div>

            {isLoading && (
                <div className="dispatch-timeline-state">
                    Loading scheduled work orders...
                </div>
            )}

            {isError && (
                <div className="dispatch-timeline-state error">
                    <span>Unable to load the technician schedule.</span>
                    {onRetry && (
                        <button type="button" onClick={onRetry}>
                            Retry
                        </button>
                    )}
                </div>
            )}

            {!isLoading && !isError && technicians.length === 0 && (
                <div className="dispatch-timeline-state">
                    No technicians are available to display.
                </div>
            )}

            {!isLoading && !isError && technicians.length > 0 && (
                <div
                    className="dispatch-timeline-scroll"
                    key={view}
                    ref={view === "DAY" ? showWorkingHours : undefined}
                >
                    {view === "DAY" ? (
                        <div className="dispatch-day-timeline">
                            <div className="dispatch-day-axis">
                                <div className="dispatch-day-technician-label">
                                    Technician
                                </div>

                                <div className="dispatch-day-hours">
                                    {HOURS.map((hour) => (
                                        <div className="dispatch-day-hour" key={hour}>
                                            {String(hour).padStart(2, "0")}:00
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {technicians.map((technician) => {
                                const jobs = getJobsForDay(
                                    technicianJobs.get(technician.id) ?? [],
                                    selectedDate
                                );

                                return (
                                    <div
                                        className="dispatch-day-row"
                                        key={technician.id}
                                    >
                                        <div className="dispatch-day-technician">
                                            {renderTechnician(technician)}
                                        </div>

                                        <div className="dispatch-day-track">
                                            <div className="dispatch-day-grid">
                                                {HOURS.map((hour) => (
                                                    <TimelineDropTarget
                                                        key={hour}
                                                        technicianId={technician.id}
                                                        date={selectedDate}
                                                        hour={hour}
                                                    />
                                                ))}
                                            </div>

                                            {jobs.map((job) => {
    const position = getJobPosition(job, selectedDate);

    return (
        <div
            className="dispatch-day-job-position"
            key={job.id}
            style={position}
        >
            <DraggableTimelineJob job={job} />
        </div>
    );
})}

                                            {jobs.length === 0 && (
                                                <span className="dispatch-day-empty">
                                                    No scheduled jobs
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="dispatch-week-timeline">
                            <div className="dispatch-week-axis">
                                <div className="dispatch-week-technician-label">
                                    Technician
                                </div>

                                {weekDays.map((day) => (
                                    <div
                                        className={`dispatch-week-day-heading ${getDateKey(day) === todayKey ? "today" : ""
                                            }`}
                                        key={getDateKey(day)}
                                    >
                                        <strong>
                                            {new Intl.DateTimeFormat("en-IN", {
                                                weekday: "short",
                                            }).format(day)}
                                        </strong>
                                        <span>
                                            {new Intl.DateTimeFormat("en-IN", {
                                                day: "numeric",
                                                month: "short",
                                            }).format(day)}
                                        </span>
                                    </div>
                                ))}
                            </div>

                            {technicians.map((technician) => {
                                const jobs = technicianJobs.get(technician.id) ?? [];

                                return (
                                    <div
                                        className="dispatch-week-row"
                                        key={technician.id}
                                    >
                                        <div className="dispatch-week-technician">
                                            {renderTechnician(technician)}
                                        </div>

                                        {weekDays.map((day) => {
                                            const dayJobs = getJobsForDay(jobs, day);

                                            return (
                                                <div
                                                    className={`dispatch-week-cell ${getDateKey(day) === todayKey ? "today" : ""
                                                        }`}
                                                    key={getDateKey(day)}
                                                >
                                                    {dayJobs.length > 0 ? (
                                                        dayJobs.map((job) => renderJob(job))
                                                    ) : (
                                                        <span className="dispatch-week-empty">—</span>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            <div className="dispatch-timeline-legend">
                <span><i className="legend-assigned" /> Assigned</span>
                <span><i className="legend-accepted" /> Accepted</span>
                <span><i className="legend-progress" /> In progress</span>
                <span><i className="legend-other" /> Other status</span>
            </div>
        </section>
    );
}

export default DispatchTimeline;
