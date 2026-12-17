"use client";

import { ui, useUi } from "@/components/use-ui";
import { UiText } from "@/components/ui-text";
import { useLanguage } from "@/contexts/language-context";
import { ArticlePreview, type ArticleAction } from "./article-workflow";
import { ArticleWritingSurface } from "./article-writing-surface";
import {
  memo,
  useState,
  useMemo,
  useEffect,
  forwardRef,
  useCallback,
  useRef,
  useId,
} from "react";
import {
  useForm,
  useFieldArray,
  useFormContext,
  useWatch,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Thumbnail } from "@/components/thumbnail";
import { editComponents } from "@/fields/registry";
import {
  initializeState,
  getDefaultValue,
  generateZodSchema,
  sanitizeObject,
} from "@/lib/schema";
import { Field } from "@/types/field";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DndContext,
  closestCenter,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  restrictToVerticalAxis,
  restrictToParentElement,
} from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import {
  Ban,
  Asterisk,
  X,
  GripVertical,
  Plus,
  Trash2,
  ChevronsDownUp,
  ChevronsUpDown,
  ChevronRight,
  CircleHelp,
  ArrowUpRight,
  Eye,
} from "lucide-react";
import { toast } from "@/components/localized-toast";
import { interpolate } from "@/lib/schema";

type BeforeSubmitHook = () => void | Promise<void>;
type RegisterBeforeSubmitHook = (
  key: string,
  hook: BeforeSubmitHook,
) => () => void;

type FieldWithReadonlyMeta = Field & {
  __inheritedReadonly?: boolean;
};

type RenderFields = (
  fields: FieldWithReadonlyMeta[],
  parentName?: string,
  registerBeforeSubmitHook?: RegisterBeforeSubmitHook,
  runBeforeSubmitHooks?: () => Promise<void>,
  inheritedReadonly?: boolean,
  keyPrefix?: string,
) => React.ReactNode[];

type NestedFieldProps = {
  field: FieldWithReadonlyMeta;
  fieldName: string;
  renderFields: RenderFields;
  registerBeforeSubmitHook?: RegisterBeforeSubmitHook;
  isOpen?: boolean;
  onToggleOpen?: () => void;
  index?: number;
  keyPrefix?: string;
};

const hasFieldPathError = (errors: unknown, fieldName: string): boolean => {
  let current: unknown = errors;
  for (const part of fieldName.split(".")) {
    if (typeof current !== "object" || current === null || !(part in current)) {
      return false;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return Boolean(current);
};

const getCollapsibleItemLabel = (
  field: Field,
  fieldValues: unknown,
  index?: number,
): string => {
  if (
    typeof field.list === "object" &&
    field.list.collapsible &&
    typeof field.list.collapsible === "object" &&
    field.list.collapsible.summary
  ) {
    return interpolate(
      field.list.collapsible.summary,
      {
        index: index !== undefined ? `${index + 1}` : "",
        fields: fieldValues as Record<string, unknown>,
      },
      "fields",
    );
  }

  return `Item ${index !== undefined ? `#${index + 1}` : ""}`;
};

const hasCollapsibleSummary = (field: Field) =>
  typeof field.list === "object" &&
  !!field.list.collapsible &&
  typeof field.list.collapsible === "object" &&
  !!field.list.collapsible.summary;

const hasExplicitReadonly = (field: Field) =>
  Boolean(field.readonly) &&
  !(field as FieldWithReadonlyMeta).__inheritedReadonly;

const SortableItem = ({
  id,
  children,
  readonly = false,
}: {
  id: string;
  children: React.ReactNode;
  readonly?: boolean;
}) => {
  const {
    attributes,
    isDragging,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id });

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex items-center gap-x-1",
        isDragging ? "opacity-50 z-50" : "z-10",
      )}
      style={style}
    >
      {!readonly && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="h-auto w-6 self-stretch cursor-move text-muted-foreground hover:text-foreground"
          {...attributes}
          {...listeners}
        >
          <GripVertical />
        </Button>
      )}
      {children}
    </div>
  );
};

const ListItemRow = memo(function ListItemRow({
  id,
  field,
  fieldName,
  index,
  isOpen,
  defaultOpen,
  isPendingRemove,
  renderFields,
  registerBeforeSubmitHook,
  onToggleOpen,
  onRequestRemove,
  onRemoveConfirm,
  onPendingRemoveChange,
}: {
  id: string;
  field: FieldWithReadonlyMeta;
  fieldName: string;
  index: number;
  isOpen?: boolean;
  defaultOpen: boolean;
  isPendingRemove: boolean;
  renderFields: RenderFields;
  registerBeforeSubmitHook?: RegisterBeforeSubmitHook;
  onToggleOpen: (index: number) => void;
  onRequestRemove: (index: number) => void;
  onRemoveConfirm: (index: number) => void;
  onPendingRemoveChange: (index: number, open: boolean) => void;
}) {
  const isReadonly = Boolean(field.readonly);
  return (
    <SortableItem id={id} readonly={isReadonly}>
      <div className="grid gap-6 flex-1">
        <SingleField
          field={field}
          fieldName={`${fieldName}.${index}`}
          keyPrefix={id}
          renderFields={renderFields}
          registerBeforeSubmitHook={registerBeforeSubmitHook}
          showLabel={false}
          isOpen={isOpen ?? defaultOpen}
          toggleOpen={() => onToggleOpen(index)}
          index={index}
        />
      </div>
      {!isReadonly && (
        <Tooltip>
          <AlertDialog
            open={isPendingRemove}
            onOpenChange={(open) => onPendingRemoveChange(index, open)}
          >
            <TooltipTrigger asChild>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground hover:text-foreground self-start"
                  onClick={() => onRequestRemove(index)}
                >
                  <Trash2 />
                </Button>
              </AlertDialogTrigger>
            </TooltipTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle><UiText text={"Remove this item?"} /></AlertDialogTitle>
                <AlertDialogDescription>
                  <UiText text={"This action cannot be undone."} /> </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel><UiText text={"Cancel"} /></AlertDialogCancel>
                <AlertDialogAction onClick={() => onRemoveConfirm(index)}>
                  <UiText text={"Remove"} /> </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <TooltipContent><UiText text={"Remove item"} /></TooltipContent>
        </Tooltip>
      )}
    </SortableItem>
  );
});

const ListField = ({
  field,
  fieldName,
  renderFields,
  registerBeforeSubmitHook,
  runBeforeSubmitHooks,
}: {
  field: FieldWithReadonlyMeta;
  fieldName: string;
  renderFields: RenderFields;
  registerBeforeSubmitHook?: RegisterBeforeSubmitHook;
  runBeforeSubmitHooks?: () => Promise<void>;
}) => {
  const ui = useUi();
  const supportsItemCollapse =
    field.type === "object" || field.type === "block";
  const isCollapsible = !!(
    supportsItemCollapse &&
    field.list &&
    !(typeof field.list === "object" && field.list?.collapsible === false)
  );
  const defaultOpen = useMemo(() => {
    const defaultCollapsed =
      isCollapsible &&
      typeof field.list === "object" &&
      field.list.collapsible &&
      typeof field.list.collapsible === "object" &&
      field.list.collapsible.collapsed;
    return !defaultCollapsed;
  }, [field.list, isCollapsible]);

  const {
    fields: arrayFields,
    append,
    remove,
    move,
  } = useFieldArray({
    name: fieldName,
  });
  const [openStates, setOpenStates] = useState<boolean[]>([]);
  const shouldShowListHeader =
    field.label !== false ||
    field.required ||
    (isCollapsible && arrayFields.length > 0);
  const isReadonly = Boolean(field.readonly);

  useEffect(() => {
    setOpenStates((prev) => {
      if (prev.length === arrayFields.length) {
        return prev;
      }
      if (prev.length === 0 && arrayFields.length > 0) {
        return Array(arrayFields.length).fill(defaultOpen);
      }
      if (prev.length < arrayFields.length) {
        return [
          ...prev,
          ...Array(arrayFields.length - prev.length).fill(defaultOpen),
        ];
      }
      return prev.slice(0, arrayFields.length);
    });
  }, [arrayFields.length, defaultOpen]);

  const toggleOpen = useCallback((index: number) => {
    setOpenStates((prev) =>
      prev.map((isOpen, currentIndex) =>
        currentIndex === index ? !isOpen : isOpen,
      ),
    );
  }, []);

  const handleDragEnd = async (event: DragEndEvent) => {
    if (isReadonly) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = arrayFields.findIndex((item) => item.id === active.id);
    const newIndex = arrayFields.findIndex((item) => item.id === over.id);

    if (oldIndex < 0 || newIndex < 0) return;

    await runBeforeSubmitHooks?.();
    setOpenStates((prev) => arrayMove(prev, oldIndex, newIndex));
    move(oldIndex, newIndex);
  };

  const addItem = async () => {
    if (isReadonly) return;
    await runBeforeSubmitHooks?.();
    append(
      field.type === "object"
        ? initializeState(field.fields, {})
        : getDefaultValue(field),
    );
    setOpenStates((prev) => [...prev, true]);
  };

  const removeItem = useCallback(
    async (index: number) => {
      if (isReadonly) return;
      await runBeforeSubmitHooks?.();
      remove(index);
      setOpenStates((prev) =>
        prev.filter((_, currentIndex) => currentIndex !== index),
      );
    },
    [isReadonly, remove, runBeforeSubmitHooks],
  );
  const [pendingRemoveIndex, setPendingRemoveIndex] = useState<number | null>(
    null,
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const modifiers = useMemo(
    () => [restrictToVerticalAxis, restrictToParentElement],
    [],
  );
  const sortableItems = useMemo(
    () => arrayFields.map((item) => item.id),
    [arrayFields],
  );

  const handleToggleOpen = useCallback(
    (index: number) => {
      toggleOpen(index);
    },
    [toggleOpen],
  );
  const handleRequestRemove = useCallback((index: number) => {
    setPendingRemoveIndex(index);
  }, []);
  const handlePendingRemoveChange = useCallback(
    (index: number, open: boolean) => {
      if (open) return;
      setPendingRemoveIndex((prev) => (prev === index ? null : prev));
    },
    [],
  );
  const handleRemoveConfirm = useCallback(
    (index: number) => {
      removeItem(index);
      setPendingRemoveIndex(null);
    },
    [removeItem],
  );

  const toggleAll = (collapsed: boolean) => {
    setOpenStates(Array(arrayFields.length).fill(!collapsed));
  };

  // We don't render <FormMessage/> in ListField, because it's already rendered in the individual fields
  return (
    <FormField
      name={fieldName}
      render={() => (
        <FormItem>
          {shouldShowListHeader && (
            <div className="flex items-center h-5 gap-x-2">
              {field.label !== false && (
                <FormLabel className="text-sm font-medium">
                  <UiText text={field.label || field.name}/>
                </FormLabel>
              )}
              {field.required && (
                <Badge variant="secondary" className="text-muted-foreground">
                  <Asterisk className="-ml-1 -mr-0.5" />
                  <UiText text={"Required"} /> </Badge>
              )}
              {hasExplicitReadonly(field) && (
                <Badge variant="secondary" className="text-muted-foreground">
                  <Ban className="-ml-0.5" />
                  <UiText text={"Readonly"} /> </Badge>
              )}
              {isCollapsible &&
                arrayFields.length > 0 &&
                (() => {
                  const isAllExpanded =
                    openStates.length > 0 && openStates.every(Boolean);
                  return (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className="ml-auto text-muted-foreground hover:text-foreground"
                      onClick={() => toggleAll(isAllExpanded)}
                    >
                      {isAllExpanded ? <ChevronsDownUp /> : <ChevronsUpDown />}
                      {isAllExpanded ? ui("Collapse all") : ui("Expand all")}
                    </Button>
                  );
                })()}
            </div>
          )}
          <div className="space-y-2">
            <DndContext
              sensors={sensors}
              modifiers={modifiers}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={sortableItems}
                strategy={verticalListSortingStrategy}
              >
                {arrayFields.map((arrayField, index) => (
                  <ListItemRow
                    key={arrayField.id}
                    id={arrayField.id}
                    field={field}
                    fieldName={fieldName}
                    index={index}
                    isOpen={openStates[index]}
                    defaultOpen={defaultOpen}
                    isPendingRemove={pendingRemoveIndex === index}
                    renderFields={renderFields}
                    registerBeforeSubmitHook={registerBeforeSubmitHook}
                    onToggleOpen={handleToggleOpen}
                    onRequestRemove={handleRequestRemove}
                    onRemoveConfirm={handleRemoveConfirm}
                    onPendingRemoveChange={handlePendingRemoveChange}
                  />
                ))}
              </SortableContext>
            </DndContext>
            <div className="flex items-center gap-2 flex-wrap">
              {isReadonly ? null : typeof field.list === "object" &&
                field.list?.max &&
                arrayFields.length >= field.list.max ? null : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addItem}
                >
                  <Plus />
                  <UiText text={"Add an item"} /> </Button>
              )}
            </div>
            <FormMessage />
          </div>
        </FormItem>
      )}
    />
  );
};

const BlocksField = forwardRef<HTMLDivElement, NestedFieldProps>(
  (props, ref) => {
    const {
      field,
      fieldName,
      renderFields,
      registerBeforeSubmitHook,
      isOpen,
      onToggleOpen,
      index,
      keyPrefix,
    } = props;

    const isCollapsible = !!(
      field.list &&
      !(typeof field.list === "object" && field.list?.collapsible === false)
    );

    const {
      control,
      setValue,
      formState: { errors },
    } = useFormContext();

    const value = useWatch({ control, name: fieldName });
    const onChange = (val: Record<string, unknown> | null) => {
      setValue(fieldName, val, { shouldDirty: true });
    };

    const hasErrors = () => {
      return hasFieldPathError(errors, fieldName);
    };

    const { blocks = [] } = field;
    const blockKey = field.blockKey || "_block";
    const selectedBlockName = value?.[blockKey];
    const [isRemoveBlockDialogOpen, setIsRemoveBlockDialogOpen] =
      useState(false);
    const isReadonly = Boolean(field.readonly);

    const handleBlockSelect = (blockName: string) => {
      if (isReadonly) return;
      const selectedBlockDef = blocks.find((b: Field) => b.name === blockName);
      if (!selectedBlockDef) return;
      let initialState: Record<string, unknown> = { [blockKey]: blockName };
      if (selectedBlockDef.fields) {
        const choiceDefaults = initializeState(selectedBlockDef.fields, {});
        initialState = { ...initialState, ...choiceDefaults };
      }
      onChange(initialState);
    };

    const handleRemoveBlock = () => {
      if (isReadonly) return;
      onChange(null);
    };

    const selectedBlockDefinition = useMemo(() => {
      const definition = blocks.find(
        (b: Field) => b.name === selectedBlockName,
      );
      return definition;
    }, [blocks, selectedBlockName]);

    const itemLabel = getCollapsibleItemLabel(field, value, index);

    return (
      <div className="space-y-3" ref={ref as React.Ref<HTMLDivElement>}>
        {!selectedBlockDefinition ? (
          <div className="rounded-lg border p-4 space-y-4">
            <div className="text-sm"><UiText text={"Choose content block:"} /></div>
            <div className="flex flex-wrap gap-2">
              {blocks.map((blockDef: Field) => (
                <Button
                  key={blockDef.name}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-x-2"
                  onClick={() => handleBlockSelect(blockDef.name)}
                  disabled={isReadonly}
                >
                  {blockDef.label || blockDef.name}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="border rounded-lg">
            <header
              className={cn(
                "flex items-center gap-x-2 px-4 h-8.5 text-sm font-medium transition-colors rounded-t-lg",
                isOpen ? "" : "rounded-b-lg",
                isCollapsible ? "cursor-pointer hover:bg-muted" : "",
              )}
              onClick={isCollapsible ? onToggleOpen : undefined}
            >
              {isCollapsible && (
                <>
                  <ChevronRight
                    className={cn(
                      "size-4 transition-transform shrink-0",
                      isOpen ? "rotate-90" : "",
                    )}
                  />
                  <span
                    className={cn(
                      "truncate",
                      hasErrors() ? "text-destructive" : "",
                    )}
                  >
                    {itemLabel}
                  </span>
                </>
              )}
              <Badge
                className="text-muted-foreground ml-auto -mr-2"
                variant="outline"
              >
                {selectedBlockDefinition.label || selectedBlockDefinition.name}

                {!isReadonly && (
                  <Tooltip>
                    <AlertDialog
                      open={isRemoveBlockDialogOpen}
                      onOpenChange={setIsRemoveBlockDialogOpen}
                    >
                      <TooltipTrigger asChild>
                        <AlertDialogTrigger asChild>
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setIsRemoveBlockDialogOpen(true);
                            }}
                            className="text-muted-foreground hover:text-foreground -my-0.5 -mx-2 px-2 transition-colors"
                          >
                            <X className="size-3" />
                          </button>
                        </AlertDialogTrigger>
                      </TooltipTrigger>
                      <AlertDialogContent
                        onClick={(event) => event.stopPropagation()}
                      >
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            <UiText text={"Remove this block?"} /> </AlertDialogTitle>
                          <AlertDialogDescription>
                            <UiText text={"This action cannot be undone."} /> </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel><UiText text={"Cancel"} /></AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => {
                              handleRemoveBlock();
                              setIsRemoveBlockDialogOpen(false);
                            }}
                          >
                            <UiText text={"Remove"} /> </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                    <TooltipContent><UiText text={"Remove block"} /></TooltipContent>
                  </Tooltip>
                )}
              </Badge>
            </header>
            <div
              className={cn("p-4 grid gap-6 border-t", isOpen ? "" : "hidden")}
            >
              {selectedBlockDefinition.type === "object" ? (
                (() => {
                  const renderedElements = renderFields(
                    selectedBlockDefinition.fields || [],
                    fieldName,
                    registerBeforeSubmitHook,
                    undefined,
                    isReadonly,
                    keyPrefix,
                  );
                  return renderedElements;
                })()
              ) : (
                <SingleField
                  field={
                    isReadonly
                      ? {
                          ...selectedBlockDefinition,
                          readonly: true,
                          __inheritedReadonly: true,
                        }
                      : selectedBlockDefinition
                  }
                  fieldName={fieldName}
                  keyPrefix={keyPrefix}
                  renderFields={renderFields}
                  registerBeforeSubmitHook={registerBeforeSubmitHook}
                  showLabel={false}
                />
              )}
            </div>
          </div>
        )}
      </div>
    );
  },
);

BlocksField.displayName = "BlocksField";

const ObjectFieldSummaryLabel = ({
  field,
  fieldName,
  index,
}: {
  field: FieldWithReadonlyMeta;
  fieldName: string;
  index?: number;
}) => {
  const { control } = useFormContext();
  const fieldValues = useWatch({ control, name: fieldName });
  return <>{getCollapsibleItemLabel(field, fieldValues, index)}</>;
};

const ObjectField = forwardRef<HTMLDivElement, NestedFieldProps>(
  (props, ref) => {
    const {
      field,
      fieldName,
      renderFields,
      registerBeforeSubmitHook,
      isOpen = true,
      onToggleOpen = () => {},
      index,
      keyPrefix,
    } = props;

    const isCollapsible = !!(
      field.list &&
      !(typeof field.list === "object" && field.list?.collapsible === false)
    );

    const {
      formState: { errors },
    } = useFormContext();

    const hasErrors = () => {
      return hasFieldPathError(errors, fieldName);
    };

    const itemLabel = hasCollapsibleSummary(field) ? (
      <ObjectFieldSummaryLabel
        field={field}
        fieldName={fieldName}
        index={index}
      />
    ) : (
      `Item ${index !== undefined ? `#${index + 1}` : ""}`
    );

    return (
      <div className="border rounded-lg">
        {isCollapsible && (
          <header
            className={cn(
              "flex items-center gap-x-2 rounded-t-lg pl-4 pr-1 h-8.5 text-sm font-medium hover:bg-muted transition-colors cursor-pointer",
              isOpen ? "" : "rounded-b-lg",
            )}
            onClick={onToggleOpen}
          >
            <ChevronRight
              className={cn(
                "size-4 transition-transform",
                isOpen ? "rotate-90" : "",
              )}
            />
            <span className={hasErrors() ? "text-destructive" : ""}>
              {itemLabel}
            </span>
          </header>
        )}
        <div
          className={cn(
            "p-4 grid gap-6",
            isCollapsible && "border-t",
            isOpen ? "" : "hidden",
          )}
        >
          {renderFields(
            field.fields || [],
            fieldName,
            registerBeforeSubmitHook,
            undefined,
            Boolean(field.readonly),
            keyPrefix,
          )}
        </div>
      </div>
    );
  },
);

ObjectField.displayName = "ObjectField";

const SingleField = ({
  field,
  fieldName,
  renderFields,
  registerBeforeSubmitHook,
  onChangeRegistered,
  showLabel = true,
  isOpen = true,
  toggleOpen = () => {},
  index = 0,
  keyPrefix,
  articleWriting = false,
  compactHelp = false,
}: {
  field: FieldWithReadonlyMeta;
  fieldName: string;
  renderFields: RenderFields;
  registerBeforeSubmitHook?: RegisterBeforeSubmitHook;
  onChangeRegistered?: () => void;
  showLabel?: boolean;
  isOpen?: boolean;
  toggleOpen?: () => void;
  index?: number;
  keyPrefix?: string;
  articleWriting?: boolean;
  compactHelp?: boolean;
}) => {
  const { t } = useLanguage();
  const {
    control,
    formState: { errors },
  } = useFormContext();
  const isRichTextField = field.type === "rich-text";
  const showLabelSlot = isRichTextField && field.options?.switcher !== false;
  const shouldShowFieldMeta =
    showLabel && (field.label !== false || field.required || showLabelSlot);
  const rawLabelSlotId = useId();
  const labelSlotId = useMemo(
    () => `field-label-slot-${rawLabelSlotId.replace(/[^a-zA-Z0-9_-]/g, "")}`,
    [rawLabelSlotId],
  );

  const isCollapsible = !!(
    field.list &&
    !(typeof field.list === "object" && field.list?.collapsible === false)
  );

  if (["object", "block"].includes(field.type)) {
    const hasErrors = () => hasFieldPathError(errors, fieldName);
    const NestedComponent = field.type === "block" ? BlocksField : ObjectField;

    return (
      <FormItem key={fieldName}>
        {shouldShowFieldMeta && (
          <div className="flex items-center h-5 gap-x-2">
            {field.label !== false && (
              <Label className={hasErrors() ? "text-destructive" : ""}>
                <UiText text={field.label || field.name}/>
              </Label>
            )}
            {field.required && (
              <Badge variant="secondary" className="text-muted-foreground">
                <Asterisk className="-ml-1 -mr-0.5" />
                <UiText text={"Required"} /> </Badge>
            )}
            {hasExplicitReadonly(field) && (
              <Badge variant="secondary" className="text-muted-foreground">
                <Ban className="-ml-0.5" />
                <UiText text={"Readonly"} /> </Badge>
            )}
          </div>
        )}
        <NestedComponent
          field={field}
          fieldName={fieldName}
          keyPrefix={keyPrefix}
          renderFields={renderFields}
          registerBeforeSubmitHook={registerBeforeSubmitHook}
          isOpen={isOpen}
          onToggleOpen={isCollapsible ? toggleOpen : undefined}
          index={isCollapsible ? index : undefined}
        />
        {field.description && (
          <FormDescription>{field.description}</FormDescription>
        )}
      </FormItem>
    );
  } else {
    let FieldComponent;

    if (typeof field.type === "string" && editComponents[field.type]) {
      FieldComponent = editComponents[field.type];
    } else {
      console.warn(
        `No component found for field type: ${field.type}. Defaulting to 'text'.`,
      );
      FieldComponent = editComponents["text"];
    }

    return (
      <FormField
        name={fieldName}
        control={control}
        render={({ field: rhfManagedFieldProps }) => (
          <FormItem data-writing-field={articleWriting ? field.name : undefined}>
            {shouldShowFieldMeta && (
              <div className={cn("flex items-center justify-between min-h-6 gap-x-2", articleWriting && "flex-wrap gap-y-1")}>
                <div className="flex items-center gap-x-2 min-w-0">
                  {field.label !== false && (
                    <FormLabel><UiText text={field.label || field.name}/></FormLabel>
                  )}
                  {field.required && (
                    <Badge
                      variant="secondary"
                      className="text-muted-foreground"
                    >
                      <Asterisk className="-ml-1 -mr-0.5" />
                      <UiText text={"Required"} /> </Badge>
                  )}
                  {hasExplicitReadonly(field) && (
                    <Badge
                      variant="secondary"
                      className="text-muted-foreground"
                    >
                      <Ban className="-ml-0.5" />
                      <UiText text={"Readonly"} /> </Badge>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {showLabelSlot && <div id={labelSlotId} className="shrink-0" />}
                  {compactHelp && field.description && (
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground"
                          aria-label={t(`Nápověda k poli ${ui(field.label || field.name)}`, `Help for ${ui(field.label || field.name)}`)}>
                          <CircleHelp aria-hidden="true" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent align="end" collisionPadding={12}
                        className="max-h-[min(360px,70dvh)] max-w-[calc(100dvw-24px)] overflow-auto text-sm leading-relaxed">
                        {field.description}
                      </PopoverContent>
                    </Popover>
                  )}
                </div>
              </div>
            )}
            <FormControl>
              {(() => {
                const sharedProps = {
                  ...rhfManagedFieldProps,
                  field,
                };
                if (articleWriting && field.name === "title" && field.type === "string") {
                  return <Input {...rhfManagedFieldProps} readOnly={field.readonly ?? undefined}
                    onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault(); }}
                    onChange={(event) => rhfManagedFieldProps.onChange(event.target.value.replace(/[\r\n]+/g, " "))} />;
                }
                if (compactHelp && field.name === "visibility" && field.type === "select") {
                  return <select {...rhfManagedFieldProps} value={rhfManagedFieldProps.value === "private" ? "private" : "public"}
                    disabled={field.readonly ?? undefined} className="min-h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                    <option value="public">{t("Online", "Online")}</option>
                    <option value="private">{t("Soukromé", "Private")}</option>
                  </select>;
                }
                if (field.type === "rich-text") {
                  return (
                    <FieldComponent
                      {...sharedProps}
                      labelSlotId={showLabelSlot ? labelSlotId : undefined}
                      registerBeforeSubmitHook={registerBeforeSubmitHook}
                      onChangeRegistered={onChangeRegistered}
                      articleToolbar={articleWriting}
                    />
                  );
                }
                return <FieldComponent {...sharedProps} />;
              })()}
            </FormControl>
            {!compactHelp && field.description && <FormDescription>{field.description}</FormDescription>}
            <FormMessage />
          </FormItem>
        )}
      />
    );
  }
};

SingleField.displayName = "SingleField";

function SharePreview({ field }: { field: Field }) {
  const { t } = useLanguage();
  const { control } = useFormContext();
  const [title, description, name, summary, image] = useWatch({
    control, name: ["seo_title", "seo_description", "title", "description", "og_image"],
  });
  const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
  const media = typeof field.options?.media === "string" ? field.options.media : "";
  return <section className="space-y-2 border-t pt-4" aria-label={t("Náhled sdílení", "Sharing preview")}>
    <h3 className="text-sm font-semibold">{t("Náhled sdílení", "Sharing preview")}</h3>
    <div className="max-w-xl overflow-hidden rounded-lg border">
      {media && text(image) && <Thumbnail name={media} path={text(image)} alt="" className="aspect-[1.91] rounded-none" />}
      <div className="space-y-1 bg-muted/40 p-3 text-sm">
        <p className="font-medium wrap-anywhere">{text(title) || text(name) || t("Bez titulku", "Untitled")}</p>
        {(text(description) || text(summary)) && <p className="text-muted-foreground wrap-anywhere">{text(description) || text(summary)}</p>}
      </div>
    </div>
    <p className="text-xs text-muted-foreground">{text(image)
      ? t("Orientační náhled. Služba může kartu zobrazit jinak.", "Approximate preview. Platforms may display the card differently.")
      : t("Bez vlastního obrázku použije web svou výchozí kartu.", "Without a custom image, the website uses its default card.")}</p>
  </section>;
}

const EntryForm = ({
  fields,
  contentObject,
  onSubmit = () => {},
  filePath,
  onDirtyChange,
  onChangeRegistered,
  article,
  templatePage,
  pageSeo,
}: {
  pageSeo?: React.ReactNode;
  fields: Field[];
  contentObject?: Record<string, unknown>;
  onSubmit: (values: Record<string, unknown>, action?: ArticleAction) => void | Promise<void>;
  filePath?: React.ReactNode;
  onDirtyChange?: (isDirty: boolean) => void;
  onChangeRegistered?: () => void;
  templatePage?: { locale: string; url: string | null };
  article?: {
    busy: boolean;
    locale: string;
    address?: string;
    onPreview: (values: Record<string, unknown>) => void;
    onPublishAttempt: () => void;
    onPreparationError: (error: unknown) => void;
    dateControl?: React.ReactNode;
    previewActions?: React.ReactNode;
    status?: React.ReactNode;
    page?: boolean;
    onVisibilityChange?: (privateEntry: boolean) => void;
  };
}) => {
  const ui = useUi();
  const { t } = useLanguage();
  const isTemplateEditor = Boolean(templatePage);
  const editorial = Boolean(article) || isTemplateEditor;
  const [editorSection, setEditorSection] = useState<"content" | "seo">("content");
  const [templatePreview, setTemplatePreview] = useState<Record<string, unknown> | null>(null);
  const previewTrigger = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const zodSchema = useMemo(() => {
    return generateZodSchema(fields);
  }, [fields]);

  const defaultValues = useMemo(() => {
    return initializeState(fields, sanitizeObject(contentObject));
  }, [fields, contentObject]);

  const form = useForm({
    resolver: zodSchema && zodResolver(zodSchema),
    defaultValues,
    reValidateMode: "onSubmit",
  });
  const visibility = form.watch("visibility");
  const reportVisibility = article?.onVisibilityChange;
  useEffect(() => { reportVisibility?.(visibility === "private"); }, [reportVisibility, visibility]);

  useEffect(() => {
    form.reset(defaultValues);
  }, [defaultValues, form]);

  useEffect(() => {
    onDirtyChange?.(form.formState.isDirty);
  }, [form.formState.isDirty, onDirtyChange]);

  const beforeSubmitHooksRef = useRef<Map<string, BeforeSubmitHook>>(new Map());

  const registerBeforeSubmitHook = useCallback(
    (key: string, hook: BeforeSubmitHook) => {
      beforeSubmitHooksRef.current.set(key, hook);
      return () => {
        beforeSubmitHooksRef.current.delete(key);
      };
    },
    [],
  );

  const renderFields: RenderFields = useCallback(
    (
      fields: FieldWithReadonlyMeta[],
      parentName?: string,
      registerBeforeSubmitHook?: RegisterBeforeSubmitHook,
      runBeforeSubmitHooks?: () => Promise<void>,
      inheritedReadonly = false,
      keyPrefix?: string,
    ): React.ReactNode[] => {
      return fields.map((field) => {
        if (!field || field.hidden) return null;
        const effectiveField =
          inheritedReadonly && !field.readonly
            ? { ...field, readonly: true, __inheritedReadonly: true }
            : field;
        const currentFieldName = parentName
          ? `${parentName}.${effectiveField.name}`
          : effectiveField.name;
        const currentFieldKey = keyPrefix
          ? `${keyPrefix}.${effectiveField.name}`
          : currentFieldName;

        if (
          effectiveField.list === true ||
          (typeof effectiveField.list === "object" &&
            effectiveField.list !== null)
        ) {
          return (
            <ListField
              key={currentFieldKey}
              field={effectiveField}
              fieldName={currentFieldName}
              renderFields={renderFields}
              registerBeforeSubmitHook={registerBeforeSubmitHook}
              runBeforeSubmitHooks={runBeforeSubmitHooks}
            />
          );
        }
        return (
          <SingleField
            key={currentFieldKey}
            field={effectiveField}
            fieldName={currentFieldName}
            keyPrefix={currentFieldKey}
            renderFields={renderFields}
            registerBeforeSubmitHook={registerBeforeSubmitHook}
            onChangeRegistered={onChangeRegistered}
            articleWriting={editorial && !parentName && (["title", "description", "body"].includes(effectiveField.name) ||
              (isTemplateEditor && effectiveField.name === "text" && effectiveField.type === "rich-text"))}
            compactHelp={editorial && !parentName}
          />
        );
      });
    },
    [editorial, isTemplateEditor, onChangeRegistered],
  );

  const runBeforeValidationHooks = useCallback(async () => {
    const hooks = Array.from(beforeSubmitHooksRef.current.values());
    for (const hook of hooks) {
      await hook();
    }
  }, []);

  const handleError = useCallback(() => {
    toast.error(ui("Please fix the errors before saving."), { duration: 5000 });
    if (editorial) {
      requestAnimationFrame(() => {
        const invalid = document.querySelector<HTMLElement>("#entry-form [aria-invalid=true]");
        if (!invalid) return;
        const panel = invalid.closest<HTMLElement>("[data-editor-section]");
        if (panel) setEditorSection(panel.dataset.editorSection === "seo" ? "seo" : "content");
        requestAnimationFrame(() => {
          const group = invalid.closest("details");
          if (group) group.open = true;
          invalid.scrollIntoView({ block: "center" });
          invalid.focus({ preventScroll: true });
        });
      });
    }
  }, [editorial, ui]);

  const handleFormSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting.current || article?.busy) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const intent = submitter instanceof HTMLButtonElement ? submitter.dataset.articleAction : undefined;
    if (article && !intent) return;
    if (intent === "publish" || intent === "withdraw") article?.onPublishAttempt();
    submitting.current = true;
    try {
      await runBeforeValidationHooks();
      if (article && intent === "preview") {
        article.onPreview(form.getValues());
        return;
      }
      const action: ArticleAction | undefined = intent === "publish"
        ? { kind: "publish", date: submitter?.dataset.articleDate || undefined }
        : intent === "draft" || intent === "withdraw" ? { kind: intent } : undefined;
      // The workflow owns this hidden field. A new entry has no saved status
      // yet, including in repositories that require it without a default.
      if (article && action && fields.some(field => field.name === "status")) {
        form.setValue("status", action.kind === "publish" ? "published" : "draft");
      }
      await form.handleSubmit(() => onSubmit(form.getValues(), action), handleError)(event);
    } catch (error) {
      if (article) article.onPreparationError(error);
      else toast.error(error instanceof Error ? error.message : ui("Failed to save file."));
    } finally {
      submitting.current = false;
    }
  };

  const render = (items: Field[]) => renderFields(items, undefined, registerBeforeSubmitHook, runBeforeValidationHooks);
  const namedFields = (names: string[]) => names.flatMap((name) => fields.filter((field) => field.name === name)
    .map(field => (article || templatePage) && field.name === "image_alt" ? { ...field, label: "Alt description" } : field));
  const filename = filePath && (
    <div className="min-w-0 space-y-2">
      <Label htmlFor="entry-filename">{article ? t("Adresa", "Address") : <UiText text={"Filename"} />}</Label>
      {filePath}
    </div>
  );
  const sections = [
    { names: ["image", "image_alt"], label: t("Úvodní fotka", "Cover image") },
    { names: ["tags"], label: t("Štítky", "Tags") },
    { names: ["sources"], label: t("Zdroje", "Sources") },
  ];
  const writingNames = ["title", "description", "body"];
  const seoNames = ["seo_title", "seo_description", "keyword", "og_image",
    ...(templatePage && fields.some(field => field.name === "seoTitle") ? ["seoTitle", "description"] : []),
    ...(templatePage ? ["seoDescription", "seoTitulek", "seoPopis"] : [])];
  const seoFields = namedFields(seoNames).filter((field) => !field.hidden);
  const shareImage = seoFields.find(field => field.name === "og_image");
  const hasSeo = seoFields.length > 0 || Boolean(pageSeo);
  const showingSeo = hasSeo && editorSection === "seo";
  const metadataNames = ["category", "author"] as const;
  const groupedNames = new Set([...writingNames, ...seoNames, ...metadataNames, "status", "published_at", "visibility", ...sections.flatMap((section) => section.names)]);
  const otherFields = fields.filter((field) => !field.hidden && !groupedNames.has(field.name));
  const visibilityFields = namedFields(["visibility"]).filter((field) => !field.hidden);
  const legacyTitle = templatePage && namedFields(["title", "nadpis"]).find(field => !field.hidden && field.type === "string");
  const legacyBody = templatePage && namedFields(["body", "text"]).find(field => !field.hidden && ["rich-text", "text", "string"].includes(field.type));

  async function previewTemplate() {
    if (!legacyTitle || !legacyBody) return;
    try {
      await runBeforeValidationHooks();
      const values = form.getValues();
      setTemplatePreview({ title: values[legacyTitle.name], body: values[legacyBody.name] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Náhled se nepodařilo připravit.", "Could not prepare the preview."));
    }
  }

  return (
    <Form {...form}>
      <form
        id="entry-form"
        onSubmit={handleFormSubmit}
        noValidate={editorial}
        className={cn("w-full min-w-0", article || templatePage ? "cms-editor-form" : "mx-auto grid max-w-screen-md items-start gap-6")}
        inert={article?.busy || undefined}
      >
        {article ? (
          <>
            {seoFields.length > 0 && <div role="group" aria-label={t("Zobrazení editoru", "Editor sections")} className="cms-tabs" data-editor-tabs>
              <button type="button" aria-pressed={!showingSeo} onClick={() => setEditorSection("content")}>{t("Obsah", "Content")}</button>
              <button type="button" aria-pressed={showingSeo} onClick={() => setEditorSection("seo")}>{t("SEO", "SEO")}</button>
            </div>}
            <div className="cms-editor-grid" data-page-editor={article.page || undefined}>
            <div className="cms-editor-rail">
              {article.previewActions}
              {article.status && <div className="cms-editor-status" data-editor-status>{article.status}</div>}
            </div>
            <div className="cms-editor-content">
              <div hidden={showingSeo} data-editor-section="content" className="cms-well">
                <h2 className="cms-section-label cms-editor-label">{t("Hlavní obsah", "Main content")}</h2>
                <ArticleWritingSurface locale={article.locale} page={article.page}>
                  {render(namedFields(["title"]))}
                  {!article.page && render(namedFields(["description"]))}
                  {render(namedFields(["body"]))}
                  {sections.filter(({ names }) => names[0] === "sources").map(({ names, label }) => {
                    const items = namedFields(names).filter(field => !field.hidden);
                    return items.length > 0 && <details key={names[0]} className="cms-editor-disclosure"><summary>{label}</summary><div>{render(items)}</div></details>;
                  })}
                </ArticleWritingSurface>
              </div>
              {seoFields.length > 0 && <div hidden={!showingSeo} data-editor-section="seo" className="cms-well">
                <h2 className="cms-section-label cms-editor-label">{t("SEO a sdílení", "SEO and sharing")}</h2>
                <div className="cms-panel space-y-5 p-4 sm:p-5">{render(seoFields)}{shareImage && <SharePreview field={shareImage} />}</div>
              </div>}
            </div>
            <div id="article-details" tabIndex={-1} data-editor-metadata className="cms-well cms-editor-details scroll-mt-32 focus-visible:outline-2 focus-visible:outline-ring">
              <aside className="cms-panel" aria-labelledby="article-details-title">
                <h2 id="article-details-title" className="sr-only">{t("Nastavení", "Settings")}</h2>
                {article.page && (filename || article.address) && <div className="cms-editor-address">{filename || <div className="space-y-1">
                  <p className="text-sm font-medium">{t("Adresa", "Address")}</p>
                  <code className="block text-xs wrap-anywhere text-brand-text">{article.address}</code>
                </div>}{filename && <code className="text-xs text-muted-foreground">{"/stranka/"}</code>}</div>}
                {(visibilityFields.length > 0 || article.dateControl || namedFields([...metadataNames]).length > 0) && <details open className="cms-editor-disclosure">
                  <summary>{article.page ? t("Viditelnost, autor a datum", "Visibility, author and date") : t("Kategorie, autor a datum", "Category, author and date")}</summary>
                  <div>{render(visibilityFields)}{render(namedFields([...metadataNames]))}{article.dateControl}</div>
                </details>}
                {((article.page ? namedFields(["description"]).some(field => !field.hidden) : filename || article.address) || otherFields.length > 0 || sections.some(({ names }) => names[0] !== "sources" && namedFields(names).some(field => !field.hidden))) && <details open className="cms-editor-disclosure">
                  <summary>{t("Další pole", "More fields")}</summary>
                  <div>
                    {!article.page && filename}
                    {!article.page && !filename && article.address && <div className="space-y-1">
                      <p className="text-sm font-medium">{t("Adresa", "Address")}</p>
                      <code className="block text-xs wrap-anywhere text-brand-text">{article.address}</code>
                    </div>}
                    {article.page && render(namedFields(["description"]))}
                    {render(otherFields)}
                    {sections.filter(({ names }) => names[0] !== "sources").map(({ names, label }) => {
                      const items = namedFields(names).filter(field => !field.hidden);
                      return items.length > 0 && <div key={names[0]} aria-label={label} className="space-y-3">{render(items)}</div>;
                    })}
                  </div>
                </details>}
              </aside>
            </div>
            </div>
          </>
        ) : templatePage ? (
          <>
            <div className="cms-tabs" role="group" aria-label={t("Zobrazení editoru", "Editor sections")}>
              <button type="button" aria-pressed={!showingSeo} onClick={() => setEditorSection("content")}>{t("Obsah", "Content")}</button>
              {hasSeo && <button type="button" aria-pressed={showingSeo} onClick={() => setEditorSection("seo")}>{t("SEO", "SEO")}</button>}
            </div>
            <div className="cms-editor-grid" data-page-editor>
              <div className="cms-editor-rail">
                <div className="cms-editor-links" data-editor-links>
                  {legacyTitle && legacyBody && <Button ref={previewTrigger} type="button" size="sm" variant="outline" onClick={() => void previewTemplate()}>
                    <Eye aria-hidden />{t("Náhled", "Preview")}
                  </Button>}
                  {templatePage.url && <Button asChild size="sm" variant="outline"><a href={templatePage.url} target="_blank" rel="noreferrer">
                    <ArrowUpRight aria-hidden />{t("Otevřít web", "Open website")}</a></Button>}
                </div>
                {templatePage.url && <div className="cms-editor-status" data-editor-status>
                  <div className="flex items-center text-xs font-medium" role="status">{t("Online", "Online")}</div>
                </div>}
              </div>
              <div className="cms-editor-content">
                <section hidden={showingSeo} data-editor-section="content" className="cms-well">
                  <h2 className="cms-section-label cms-editor-label">{t("Hlavní obsah", "Main content")}</h2>
                  {templatePage.url
                    ? <ArticleWritingSurface locale={templatePage.locale} page>{render(fields.filter(field => !seoNames.includes(field.name)).map(field =>
                      field.name === "image_alt" ? { ...field, label: "Alt description" } : field))}</ArticleWritingSurface>
                    : <div className="cms-panel space-y-5 p-4 sm:p-5">{render(fields.filter(field => !seoNames.includes(field.name)))}</div>}
                </section>
                {hasSeo && <section hidden={!showingSeo} data-editor-section="seo" className="cms-well">
                  <h2 className="cms-section-label cms-editor-label">{t("SEO a sdílení", "SEO and sharing")}</h2>
                  <div className="cms-panel space-y-5 p-4">
                    {pageSeo}
                    {pageSeo && seoFields.some(field => field.name !== "og_image" && field.name !== "keyword")
                      ? <details className="cms-editor-disclosure">
                          <summary>{t("Výchozí texty stránky", "Page defaults")}</summary>
                          {render(seoFields.filter(field => !["og_image", "keyword"].includes(field.name)))}
                        </details> : null}
                    {render(pageSeo ? seoFields.filter(field => ["og_image", "keyword"].includes(field.name)) : seoFields)}
                    {shareImage && <SharePreview field={shareImage} />}
                  </div>
                </section>}
              </div>
              {templatePage.url && <div className="cms-editor-details cms-well" data-editor-metadata><aside className="cms-panel space-y-1">
                <h2 className="text-sm font-medium">{t("Adresa", "Address")}</h2>
                <a className="text-sm text-brand-text hover:underline wrap-anywhere" href={templatePage.url} target="_blank" rel="noreferrer">{new URL(templatePage.url).pathname}</a>
              </aside></div>}
            </div>
          </>
        ) : (
          <>
            {filename}
            {render(fields)}
          </>
        )}
      </form>
      {templatePage && <ArticlePreview page contentOnly locale={templatePage.locale} values={templatePreview}
        bodyField={legacyBody && legacyBody.type === "rich-text" ? legacyBody : undefined}
        onClose={() => setTemplatePreview(null)} returnFocus={() => previewTrigger.current?.focus()} />}
    </Form>
  );
};

export { EntryForm };
