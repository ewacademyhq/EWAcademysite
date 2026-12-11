"use client";

import { useMemo, useState } from "react";
import { formatARS } from "@/lib/format";
import { Reveal } from "@/components/ui/Reveal";
import type { CatalogoCourse } from "@/lib/data/courses";
import { formatHorarioSemanal } from "@/lib/schedule";

function ProximamenteTile({ grande = false }: { grande?: boolean }) {
  return (
    <div
      className={`flex flex-col items-center justify-center border border-dashed border-[var(--line2)] bg-[var(--surface)] text-center ${
        grande ? "px-6 py-16" : "p-[26px]"
      }`}
    >
      <div
        className="font-bold uppercase text-[var(--accent)]"
        style={{ fontFamily: "var(--font-humane)", fontSize: grande ? "40px" : "26px", lineHeight: 0.85 }}
      >
        Próximamente
      </div>
      <p className="mt-3 max-w-[32ch] text-[13.5px] leading-[1.6] text-[var(--dim)]">
        {grande
          ? "Estamos preparando los primeros cursos de esta vertical."
          : "Sumamos cursos nuevos todo el tiempo."}
      </p>
    </div>
  );
}

export function Catalogo({
  courses: allCourses,
  verticales,
}: {
  courses: CatalogoCourse[];
  verticales: string[];
}) {
  const [filter, setFilter] = useState<string>("Todas");

  // Las verticales del filtro salen de la tabla real, no de los cursos que
  // ya tienen algo cargado — así una vertical nueva aparece como filtro
  // (con su tile de "Próximamente") desde el día que se crea, aunque
  // todavía no tenga ningún curso.
  const FILTERS = useMemo(() => ["Todas", ...verticales], [verticales]);

  const courses = useMemo(
    () =>
      filter === "Todas"
        ? allCourses
        : allCourses.filter((c) => c.vertical === filter),
    [filter, allCourses]
  );

  return (
    <section id="catalogo" className="px-8 py-[76px]">
      <div className="mx-auto max-w-[1280px]">
        <Reveal>
          <div className="text-[11.5px] font-medium uppercase tracking-[.2em] text-[var(--accent)]">
            01 — Catálogo
          </div>
          <h2
            className="mt-3 font-bold uppercase text-[var(--text)]"
            style={{ fontFamily: "var(--font-humane)", fontSize: "clamp(40px, 10vw, 76px)", lineHeight: 0.85 }}
          >
            Especializaciones
          </h2>
        </Reveal>

        <Reveal className="mt-8 flex flex-wrap gap-px bg-[var(--line)]">
          {FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-5 py-2.5 text-[13px] font-medium uppercase tracking-[.06em] transition-colors ${
                filter === f
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "bg-[var(--bg)] text-[var(--dim)] hover:text-[var(--text)]"
              }`}
            >
              {f}
            </button>
          ))}
        </Reveal>

        <Reveal
          as="div"
          className="mt-px grid gap-px bg-[var(--line)]"
          key={filter}
        >
          {courses.length === 0 ? (
            <ProximamenteTile grande />
          ) : (
          <div
            className="grid gap-px bg-[var(--line)]"
            style={{ gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))" }}
          >
            {courses.map((course) => (
              <article
                key={course.code}
                className="group flex flex-col bg-[var(--surface)] p-[26px] transition-colors hover:bg-[var(--surface2)]"
              >
                {course.imagenUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={course.imagenUrl}
                    alt={course.titulo}
                    className="-mx-[26px] -mt-[26px] mb-5 h-[140px] w-[calc(100%+52px)] object-cover"
                  />
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium uppercase tracking-[.12em] text-[var(--accent-ink)]">
                    {course.vertical}
                  </span>
                  <span className="border border-[var(--line2)] px-2.5 py-1 text-[11px] font-medium uppercase tracking-[.12em] text-[var(--dim)]">
                    {course.modalidad === "cohorte" ? "Cohorte" : "Autogestionado"}
                  </span>
                </div>

                <h3 className="mt-4 text-[21px] leading-[1.24] font-medium tracking-[-.01em]">
                  {course.titulo}
                </h3>
                <p className="mt-2.5 flex-1 text-[14.5px] leading-[1.6] text-[var(--dim)]">
                  {course.desc}
                </p>

                <div className="mt-6 border-t border-[var(--line)] pt-5">
                  <div className="flex items-baseline gap-2">
                    <span
                      className="font-bold text-[var(--text)]"
                      style={{ fontFamily: "var(--font-humane)", fontSize: "40px", lineHeight: 0.8 }}
                    >
                      {formatARS(course.precio)}
                    </span>
                    <span className="text-[11px] uppercase tracking-[.1em] text-[var(--faint)]">
                      pago único
                    </span>
                  </div>
                  {course.fechas.length === 0 ? (
                    <>
                      <div className="mt-2 text-[13px] text-[var(--dim)]">
                        <span className="text-[var(--accent)]">→</span> Ingreso inmediato
                      </div>
                      {course.duracion && (
                        <div className="mt-1 text-[13px] text-[var(--dim)]">
                          <span className="text-[var(--accent)]">→</span> Duración {course.duracion}
                        </div>
                      )}
                      <a
                        href={`/checkout/${course.code}`}
                        className="mt-5 flex h-11 items-center justify-between border border-[var(--accent)] px-5 text-[13px] font-medium uppercase tracking-[.06em] text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
                      >
                        Matricularme <span>→</span>
                      </a>
                    </>
                  ) : (
                    <>
                      {course.duracion && (
                        <div className="mt-2 text-[13px] text-[var(--dim)]">
                          <span className="text-[var(--accent)]">→</span> Duración {course.duracion}
                        </div>
                      )}
                      {course.fechas.length === 1 &&
                        (() => {
                          const horario = formatHorarioSemanal(course.diasSemana, course.horaInicio);
                          return horario ? (
                            <div className="mt-1 text-[13px] text-[var(--dim)]">
                              <span className="text-[var(--accent)]">→</span> Clases {horario}
                            </div>
                          ) : null;
                        })()}
                      <div className="mt-3 text-[11px] font-medium uppercase tracking-[.1em] text-[var(--faint)]">
                        {course.fechas.length > 1 ? "Elegí tu fecha" : "Fecha de inicio"}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {course.fechas.map((f) =>
                          f.cupoLleno ? (
                            <span
                              key={f.code}
                              className="flex cursor-not-allowed flex-col items-center justify-center border border-[var(--line2)] px-4 py-1.5 text-[12.5px] text-[var(--faint)] opacity-60"
                              title="Esta fecha ya completó su cupo de alumnos"
                            >
                              <span>{f.fecha} · sin cupo</span>
                              {f.fechaFin && <span className="text-[10.5px]">Termina aprox. {f.fechaFin}</span>}
                            </span>
                          ) : (
                            <a
                              key={f.code}
                              href={`/checkout/${f.code}`}
                              className="flex flex-col items-center justify-center border border-[var(--accent)] px-4 py-1.5 text-[12.5px] font-medium text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
                            >
                              <span>{f.fecha}</span>
                              {f.fechaFin && (
                                <span className="text-[10.5px] font-normal opacity-80">Termina aprox. {f.fechaFin}</span>
                              )}
                            </a>
                          )
                        )}
                      </div>
                      {course.fechas.some((f) => f.fechaFin) && (
                        <p className="mt-2 text-[11px] leading-[1.4] text-[var(--faint)]">
                          La fecha de fin es aproximada — puede moverse por feriados, clases reprogramadas u otros
                          imprevistos.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </article>
            ))}
            <ProximamenteTile />
          </div>
          )}
        </Reveal>
      </div>
    </section>
  );
}
