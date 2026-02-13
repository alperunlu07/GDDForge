"use client";

import React from "react";
import { GDDNode } from "@/types/gdd";
import { Info, Sparkles } from "lucide-react";

interface HelperCardProps {
    node: GDDNode;
    onChipClick: (text: string) => void;
}

export default function HelperCard({ node, onChipClick }: HelperCardProps) {
    if (!node.description && (!node.suggestedAnswers || node.suggestedAnswers.length === 0)) {
        return null;
    }

    return (
        <div className="helper-card">
            {node.description && (
                <div className="helper-description">
                    <div className="helper-description-header">
                        <Info size={14} />
                        <span>What should I write?</span>
                    </div>
                    <p>{node.description}</p>
                </div>
            )}

            {node.suggestedAnswers && node.suggestedAnswers.length > 0 && (
                <div className="helper-chips">
                    <div className="helper-chips-header">
                        <Sparkles size={14} />
                        <span>Suggested answers</span>
                    </div>
                    <div className="chips-container">
                        {node.suggestedAnswers.map((answer, idx) => (
                            <button
                                key={idx}
                                type="button"
                                className="chip"
                                onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onChipClick(answer);
                                }}
                                title="Click to insert into the editor"
                            >
                                {answer}
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
